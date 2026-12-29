import { CLOUD_MODEL_CATALOG } from 'samwell-shared';
import { describe, expect, it } from 'vitest';

import { dearestPricing, modelCharge, type TurnUsage } from '../chat/charge.js';
import { findServedModel } from '../model-directory.js';

const usage = (over: Partial<TurnUsage> = {}): TurnUsage => ({
  costUsd: null,
  promptTokens: 10_000,
  cachedPromptTokens: 0,
  completionTokens: 1_000,
  ...over,
});
const sonnet = findServedModel('anthropic/claude-sonnet-5.5', CLOUD_MODEL_CATALOG);
const opus = CLOUD_MODEL_CATALOG.find((model) => model.id === 'anthropic/claude-opus-5.5')!;

describe('modelCharge', () => {
  it('charges what OpenRouter reported, whatever the tokens would have priced at', () => {
    const charge = modelCharge(usage({ costUsd: 0.1234 }), sonnet, CLOUD_MODEL_CATALOG);
    expect(charge).toMatchObject({ costUsd: 0.1234, source: 'reported' });
  });

  it('believes a reported cost of nothing', () => {
    expect(modelCharge(usage({ costUsd: 0 }), sonnet, CLOUD_MODEL_CATALOG).costUsd).toBe(0);
  });

  it('prices the tokens at the served model’s rates when no cost came', () => {
    // 10,000 in at $2 a million, 1,000 out at $10.
    const charge = modelCharge(usage(), sonnet, CLOUD_MODEL_CATALOG);
    expect(charge.source).toBe('served');
    expect(charge.costUsd).toBeCloseTo(0.03, 10);
    expect(charge.pricing).toEqual(sonnet!.pricing);
  });

  it('charges cached tokens at the cached rate', () => {
    const charge = modelCharge(usage({ cachedPromptTokens: 10_000 }), sonnet, CLOUD_MODEL_CATALOG);
    expect(charge.costUsd).toBeCloseTo(0.012, 10);
  });

  it('falls back to the dearest rates known when the served model is unknown', () => {
    const charge = modelCharge(usage(), null, CLOUD_MODEL_CATALOG);
    expect(charge.source).toBe('dearest');
    // Opus: $4 in, $20 out.
    expect(charge.costUsd).toBeCloseTo(0.06, 10);
  });
});

describe('dearestPricing', () => {
  it('is the dearest of the server’s rows', () => {
    const dearer = { ...opus, id: 'x/dearer', inputPricePerMillion: 40, outputPricePerMillion: 200 };
    expect(dearestPricing([dearer]).outputPricePerMillion).toBe(200);
  });

  it('still has an answer when the table is empty or unpriced', () => {
    expect(dearestPricing([]).outputPricePerMillion).toBe(20);
    expect(dearestPricing([{ ...opus, inputPricePerMillion: null }]).outputPricePerMillion).toBe(20);
  });
});
