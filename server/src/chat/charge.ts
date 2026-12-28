/**
 * What the model's part of a turn cost, in dollars.
 *
 * OpenRouter says, on the stream: `usage.cost`, summed over the turn's steps,
 * cache writes included. That is what the reader is charged. When it does not
 * say, the tokens are priced at the served model's rates, and when that model
 * is unknown, at the dearest rates known, so an unpriced answer is never a
 * cheap one.
 */
import {
  CLOUD_MODEL_CATALOG,
  FORECAST_WORKLOAD,
  modelCostUsd,
  resolveCachedTokens,
  type CloudModelOption,
  type ModelPricing,
} from 'samwell-shared';

import { knownFromCatalogue, type KnownModel } from '../model-directory.js';

/**
 * The share of input tokens caching removes, on typical traffic. Only for a
 * provider that reports no split at all: a reported number is always believed,
 * since assuming less caching than happened overcharges the reader.
 */
export const CACHED_SHARE = FORECAST_WORKLOAD.cachedInputTokens / FORECAST_WORKLOAD.inputTokens;

export interface TurnUsage {
  costUsd: number | null;
  promptTokens: number | null;
  cachedPromptTokens: number | null;
  completionTokens: number | null;
}

export interface Charge {
  costUsd: number;
  source: 'reported' | 'served' | 'dearest';
  /** The rates to record beside the charge, where they are known. */
  pricing: ModelPricing | null;
}

/**
 * The dearest rates among the models the server keeps a row for, and the ones
 * it ships knowing. Not OpenRouter's whole list, whose top end costs fifty
 * times anything the router would pick.
 */
export function dearestPricing(catalogue: CloudModelOption[]): ModelPricing {
  const priced = [...catalogue, ...CLOUD_MODEL_CATALOG].flatMap((model) => knownFromCatalogue(model).pricing ?? []);
  return priced.reduce((dearest, pricing) =>
    modelCostUsd(pricing, FORECAST_WORKLOAD) > modelCostUsd(dearest, FORECAST_WORKLOAD) ? pricing : dearest,
  );
}

export function modelCharge(usage: TurnUsage, served: KnownModel | null, catalogue: CloudModelOption[]): Charge {
  if (usage.costUsd != null && Number.isFinite(usage.costUsd) && usage.costUsd >= 0) {
    return { costUsd: usage.costUsd, source: 'reported', pricing: served?.pricing ?? null };
  }
  const pricing = served?.pricing ?? dearestPricing(catalogue);
  const promptTokens = usage.promptTokens ?? 0;
  return {
    costUsd: modelCostUsd(pricing, {
      inputTokens: promptTokens,
      cachedInputTokens: resolveCachedTokens(promptTokens, usage.cachedPromptTokens, CACHED_SHARE),
      outputTokens: usage.completionTokens ?? 0,
    }),
    source: served?.pricing ? 'served' : 'dearest',
    pricing,
  };
}
