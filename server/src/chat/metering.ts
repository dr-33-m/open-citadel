/**
 * Settling a turn: reading what it cost off the stream, charging it, and
 * telling the app its balance.
 */
import type { StreamChunk } from '@tanstack/ai';
import {
  FORECAST_WORKLOAD,
  costToCredits,
  modelCostUsd,
  resolveCachedTokens,
  type ModelPricing,
} from 'samwell-shared';

import { peekCredits, releaseReservation, settleCredits } from '../billing.js';
import { recordTurnSpend } from '../credit-turn.js';
import { updateUsageEvent } from '../db.js';
import { turnCredits } from './turn-state.js';

/**
 * The share of input tokens caching removes, on the traffic the forecast was
 * built from.
 *
 * Used by the ESTIMATE, which is made before the request goes out and so
 * cannot know the real split. The SETTLE does know it: OpenRouter reports
 * `prompt_tokens_details.cached_tokens` and `@tanstack/ai-openrouter` copies
 * `promptTokensDetails` through verbatim, so `extractUsage` reads it and the
 * charge is built on what actually happened. This ratio is the settle's
 * fallback only, for a provider that reports no split at all.
 *
 * It is deliberately below the 95% the export observed. For the estimate that
 * is the safe direction - it holds slightly more than the turn will need. It
 * would be the WRONG direction for a charge, which is why the charge does not
 * use it when the real number is there: assuming less caching than happened
 * bills the reader for fresh tokens they never paid for.
 */
export const CACHED_SHARE = FORECAST_WORKLOAD.cachedInputTokens / FORECAST_WORKLOAD.inputTokens;

export type MeteredBilling = {
  accountId: string;
  pricing: ModelPricing;
  creditValue: number;
  turnKey: string;
  /** What this turn may spend in total, set when it was admitted. */
  turnCeiling: number;
  /** Dollars spent outside the model's own tokens (web searches), read at the settle. */
  extraCostUsd: () => number;
  /** False when the run ended without asking the model anything. See `createOneRun`. */
  calledModel: () => boolean;
};

function extractUsage(chunk: StreamChunk) {
  const usage = (chunk as { usage?: unknown }).usage as
    | {
        promptTokens?: number;
        completionTokens?: number;
        totalTokens?: number;
        cost?: number;
        /**
         * The real cache split, and it does arrive.
         *
         * The adapter copies `promptTokensDetails` through verbatim, and
         * OpenRouter's own details carry `cachedTokens`. Reading it is what
         * stops the charge being built on an assumed ratio - and the
         * assumption was the pessimistic one, so believing it overcharged the
         * reader on every cached turn.
         */
        promptTokensDetails?: { cachedTokens?: number } | null;
      }
    | undefined;

  const cached = usage?.promptTokensDetails?.cachedTokens;

  return {
    promptTokens: usage?.promptTokens ?? null,
    cachedPromptTokens: typeof cached === 'number' && cached >= 0 ? cached : null,
    completionTokens: usage?.completionTokens ?? null,
    totalTokens: usage?.totalTokens ?? null,
    costUsd: usage?.cost ?? null,
  };
}

/** Charge a finished turn, and return the balance chunk the app draws from. */
async function settle(
  chunk: StreamChunk,
  usageEventId: string,
  threadId: string,
  billing: MeteredBilling,
): Promise<StreamChunk> {
  const usage = extractUsage(chunk);
  const promptTokens = usage.promptTokens ?? 0;
  const completionTokens = usage.completionTokens ?? 0;
  /*
   * The reported split if there is one, the forecast ratio only when there is
   * not. The reader is charged on what actually happened wherever that is
   * knowable, which is the whole promise the credit system makes.
   */
  const cachedTokens = resolveCachedTokens(promptTokens, usage.cachedPromptTokens, CACHED_SHARE);
  const extraUsd = billing.extraCostUsd();
  // A request that only carries an approval to the app costs nothing, and
  // `costToCredits` never charges less than one.
  const free = !billing.calledModel() && extraUsd === 0;
  const actual = free
    ? 0
    : costToCredits(
        modelCostUsd(billing.pricing, {
          inputTokens: promptTokens,
          cachedInputTokens: cachedTokens,
          outputTokens: completionTokens,
        }) + extraUsd,
        billing.creditValue,
      );
  const spend = recordTurnSpend(turnCredits, billing.turnKey, actual, billing.turnCeiling, Date.now());
  const settled = await settleCredits({
    usageEventId,
    actualCredits: actual,
    omitZeroLedgerRow: free,
    // The recorded cost is everything the turn spent, searches too.
    usage: extraUsd > 0 ? { ...usage, costUsd: (usage.costUsd ?? 0) + extraUsd } : usage,
    priceSnapshot: {
      inputPricePerMillion: billing.pricing.inputPricePerMillion,
      outputPricePerMillion: billing.pricing.outputPricePerMillion,
    },
    description: spend.crossed
      ? `Turn passed its ${billing.turnCeiling} credit ceiling (${spend.total} spent).`
      : undefined,
  });
  const fresh = await peekCredits(billing.accountId);
  return {
    type: 'CUSTOM',
    name: 'samwell-credits',
    value: {
      balance: settled.settled ? settled.balance : fresh?.available ?? null,
      available: fresh?.available ?? null,
      spentThisTurn: spend.total,
    },
    threadId,
    runId: usageEventId,
    timestamp: Date.now(),
  } as StreamChunk;
}

/** A turn that failed costs nothing: any hold goes back and the record says why. */
async function abandon(usageEventId: string, billing: MeteredBilling | null, error: string) {
  if (billing) await releaseReservation({ usageEventId, error });
  else await updateUsageEvent(usageEventId, { status: 'errored', error });
}

/**
 * The run's stream, metered as it passes. `billing` is null for a turn on the
 * house, which is recorded but charged to nobody.
 */
export async function* meterStream(
  stream: AsyncIterable<StreamChunk>,
  usageEventId: string,
  threadId: string,
  modelId: string,
  billing: MeteredBilling | null,
): AsyncIterable<StreamChunk> {
  let settled = false;

  try {
    for await (const chunk of stream) {
      if (chunk.type === 'RUN_FINISHED') {
        settled = true;
        if (!billing) {
          // On the house: the turn costs real money and is recorded, but
          // there is no balance to charge and none must exist.
          await updateUsageEvent(usageEventId, { status: 'completed', ...extractUsage(chunk) });
        } else {
          /*
           * The balance, ahead of the terminal chunk, so the app can draw it
           * without a second round trip (spec §13.9). Deliberately yielded
           * BEFORE `RUN_FINISHED`, which the `yield chunk` below delivers
           * after this: a client that stops reading at the terminal event
           * still gets the balance. A copy of the app that does not know the
           * chunk ignores it.
           */
          yield await settle(chunk, usageEventId, threadId, billing);
        }
      } else if (chunk.type === 'RUN_ERROR') {
        settled = true;
        /*
         * Said here, because nothing else says it. An error that arrives as
         * an event is not thrown, so the catch below never sees it; unlogged,
         * a request OpenRouter refused outright looked from the log like a
         * turn that simply never ended.
         */
        console.error(`[Samwell Cloud] Run error on ${modelId}: ${JSON.stringify(chunk).slice(0, 800)}`);
        await abandon(usageEventId, billing, chunk.message ?? 'Run error');
      }

      yield chunk;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown stream error';
    console.error('[Samwell Cloud] Stream failed:', error);
    settled = true;
    await abandon(usageEventId, billing, message);
    yield {
      type: 'RUN_ERROR',
      threadId,
      runId: usageEventId,
      model: modelId,
      timestamp: Date.now(),
      message,
    } as StreamChunk;
  } finally {
    if (!settled) await abandon(usageEventId, billing, 'Stream closed before a terminal event.');
  }
}
