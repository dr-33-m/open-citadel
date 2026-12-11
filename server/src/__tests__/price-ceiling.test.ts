import { CLOUD_MODEL_CATALOG, CREDIT_PLANS, creditValueUsd } from 'samwell-shared';
import { describe, expect, it } from 'vitest';

import { maxPriceFor } from '../chat/price-ceiling.js';

const creditValue = creditValueUsd(CREDIT_PLANS.maester);
const ceiling = (neurons: number, promptTokens = 10_000) => maxPriceFor({ neurons, creditValue, promptTokens });

/** The seeded models a ceiling lets through. */
function within(neurons: number, promptTokens = 10_000): string[] {
  const max = ceiling(neurons, promptTokens);
  return CLOUD_MODEL_CATALOG.filter(
    (model) => model.inputPricePerMillion! <= max.prompt && model.outputPricePerMillion! <= max.completion,
  ).map((model) => model.id);
}

describe('maxPriceFor', () => {
  it('leaves every model in reach on a full balance, even with a long thread', () => {
    expect(within(2_500)).toHaveLength(CLOUD_MODEL_CATALOG.length);
    expect(within(2_500, 70_000)).toHaveLength(CLOUD_MODEL_CATALOG.length);
  });

  it('leaves only the lighter models when the balance is low', () => {
    // 20 neurons is under two cents.
    const reach = within(20);
    expect(reach).toContain('anthropic/claude-haiku-5.5');
    expect(reach).toContain('z-ai/glm-5.3-flash');
    expect(reach).not.toContain('anthropic/claude-sonnet-5.5');
    expect(reach).not.toContain('anthropic/claude-opus-5.5');
  });

  it('can leave nothing at all with almost nothing left', () => {
    // Which is what the retry on the server's own model is for.
    expect(within(1)).toEqual([]);
  });

  it('never asks for a negative price', () => {
    expect(ceiling(-5)).toEqual({ prompt: 0, completion: 0 });
  });

  it('is the same rule whatever the plan, since a neuron is worth the same on each', () => {
    const values = Object.values(CREDIT_PLANS).map(creditValueUsd);
    const ceilings = values.map((value) => maxPriceFor({ neurons: 100, creditValue: value, promptTokens: 20_000 }));
    expect(ceilings[1]).toEqual(ceilings[0]);
    expect(ceilings[2]).toEqual(ceilings[0]);
  });

  it('spends half on reading and half on writing', () => {
    const { prompt, completion } = ceiling(100, 20_000);
    const dollars = 100 * creditValue;
    expect((20_000 * prompt) / 1e6).toBeCloseTo(dollars / 2, 5);
    expect((2_000 * completion) / 1e6).toBeCloseTo(dollars / 2, 5);
  });

  it('tightens as the request grows, and never assumes less than a typical one', () => {
    expect(ceiling(100, 40_000).prompt).toBeLessThan(ceiling(100, 20_000).prompt);
    expect(ceiling(100, 10).prompt).toBe(ceiling(100, 12_817).prompt);
  });
});
