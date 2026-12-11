import { describe, expect, it } from 'vitest';

import {
    CREDIT_PLANS,
    PLANS,
    PLAN_ORDER,
    applyMonthlyGrant,
    bestPlan,
    costToCredits,
    creditValueUsd,
    modelCostUsd,
    planForEntitlement,
    planForPackage,
    planIncludes,
    resolveCachedTokens,
    type ModelPricing,
    type PlanId,
} from '../billing';
import { CLOUD_MODEL_CATALOG, readSamwellBrain } from '../models';

describe('credit value', () => {
  it('derives the same value on every plan', () => {
    // A credit has to mean one thing whatever somebody pays, so a balance
    // survives a plan change without being re-explained.
    const values = PLANS.map(creditValueUsd);
    for (const value of values) expect(value).toBeCloseTo(0.0008, 10);
  });

  it('is derived from the budget rather than written down', () => {
    // The guard against the literal drifting away from the plan it came from.
    for (const plan of PLANS) {
      expect(creditValueUsd(plan)).toBe(plan.aiBudgetUsd / plan.monthlyCredits);
    }
  });

  it('spends exactly the AI budget when a grant is fully used', () => {
    for (const plan of PLANS) {
      expect(plan.monthlyCredits * creditValueUsd(plan)).toBeCloseTo(plan.aiBudgetUsd, 10);
    }
  });
});

describe('cost to credits', () => {
  const creditValue = 0.0008;

  it('matches the worked example from the specification', () => {
    // 10,000 in at $1.40/M and 2,000 out at $4.40/M is $0.0228, which is
    // 28.5 credits, which is charged as 29.
    const pricing: ModelPricing = {
      inputPricePerMillion: 1.4,
      outputPricePerMillion: 4.4,
      cachedInputPricePerMillion: null,
    };
    const cost = modelCostUsd(pricing, {
      inputTokens: 10_000,
      cachedInputTokens: 0,
      outputTokens: 2_000,
    });
    expect(cost).toBeCloseTo(0.0228, 10);
    expect(costToCredits(cost, creditValue)).toBe(29);
  });

  it('rounds up, so cheap turns can never add up to unbilled spend', () => {
    expect(costToCredits(0.00081, creditValue)).toBe(2);
    expect(costToCredits(0.0008, creditValue)).toBe(1);
  });

  it('never charges nothing for a turn that happened', () => {
    expect(costToCredits(0.0000001, creditValue)).toBe(1);
    expect(costToCredits(0, creditValue)).toBe(1);
  });
});

describe('cached input', () => {
  const pricing: ModelPricing = {
    inputPricePerMillion: 2,
    outputPricePerMillion: 10,
    cachedInputPricePerMillion: 0.2,
  };

  it('charges the cached rate for the cached share', () => {
    const cost = modelCostUsd(pricing, {
      inputTokens: 10_000,
      cachedInputTokens: 9_000,
      outputTokens: 0,
    });
    // 1,000 fresh at $2/M plus 9,000 cached at $0.20/M.
    expect(cost).toBeCloseTo(0.002 + 0.0018, 10);
  });

  it('falls back to the full rate when the provider does not cache', () => {
    const uncached: ModelPricing = { ...pricing, cachedInputPricePerMillion: null };
    const workload = { inputTokens: 10_000, cachedInputTokens: 9_000, outputTokens: 0 };
    expect(modelCostUsd(uncached, workload)).toBeCloseTo(0.02, 10);
  });

  it('cannot report more cached tokens than were sent', () => {
    const cost = modelCostUsd(pricing, {
      inputTokens: 1_000,
      cachedInputTokens: 9_999,
      outputTokens: 0,
    });
    expect(cost).toBeCloseTo(0.0002, 10);
  });
});

describe('resolveCachedTokens', () => {
  const share = 0.828;

  it('believes the provider over the guess', () => {
    // The bug this exists to prevent: assuming 82.8% cached when the provider
    // actually cached 95% bills the reader for fresh tokens at ten times what
    // they really cost. On the observed median call that is most of the turn.
    expect(resolveCachedTokens(20_000, 19_000, share)).toBe(19_000);
  });

  it('falls back to the share only when nothing was reported', () => {
    expect(resolveCachedTokens(20_000, null, share)).toBe(16_560);
    expect(resolveCachedTokens(20_000, undefined, share)).toBe(16_560);
  });

  it('charges the real cost when a provider reports no caching at all', () => {
    // Zero is a report, not a missing value, and must not be replaced by the
    // guess - that would undercharge on an uncached provider.
    expect(resolveCachedTokens(20_000, 0, share)).toBe(0);
  });

  it('never claims more cached tokens than were sent', () => {
    // Otherwise a provider over-reporting would make a turn cost less than
    // nothing.
    expect(resolveCachedTokens(1_000, 9_999, share)).toBe(1_000);
  });

  it('is unbothered by nonsense', () => {
    expect(resolveCachedTokens(0, null, share)).toBe(0);
    expect(resolveCachedTokens(-5, null, share)).toBe(0);
    expect(resolveCachedTokens(1_000, -20, share)).toBe(0);
    expect(resolveCachedTokens(1_000, Number.NaN, share)).toBe(828);
    expect(resolveCachedTokens(1_000, null, 5)).toBe(1_000);
  });

  it('costs strictly less when more of the prompt was cached', () => {
    const pricing: ModelPricing = {
      inputPricePerMillion: 2,
      outputPricePerMillion: 10,
      cachedInputPricePerMillion: 0.2,
    };
    const cost = (cached: number | null) =>
      modelCostUsd(pricing, {
        inputTokens: 20_000,
        cachedInputTokens: resolveCachedTokens(20_000, cached, share),
        outputTokens: 500,
      });
    expect(cost(19_000)).toBeLessThan(cost(null));
  });
});

describe('plan ordering and access', () => {
  it('is cumulative upward and closed downward', () => {
    const expected: Record<PlanId, PlanId[]> = {
      maester: ['maester'],
      grand_maester: ['maester', 'grand_maester'],
      archmaester: ['maester', 'grand_maester', 'archmaester'],
    };
    for (const held of PLAN_ORDER) {
      for (const needed of PLAN_ORDER) {
        expect(planIncludes(held, needed)).toBe(expected[held].includes(needed));
      }
    }
  });

  it('maps package identifiers back to plans exactly', () => {
    // Not by pattern: '$rc_monthly_maester' is a suffix of
    // '$rc_monthly_grand_maester', so anything fuzzy hands the dearer plan's
    // card to the cheaper one.
    for (const plan of PLANS) {
      expect(planForPackage(plan.packageId)).toBe(plan.id);
    }
    expect(planForPackage('$rc_monthly')).toBeNull();
    expect(new Set(PLANS.map((p) => p.packageId)).size).toBe(PLANS.length);
  });

  it('maps entitlement keys back to plans', () => {
    for (const plan of PLANS) {
      expect(planForEntitlement(plan.entitlement)).toBe(plan.id);
    }
    expect(planForEntitlement('something_else')).toBeNull();
  });

  it('takes the best plan when a customer holds more than one', () => {
    expect(bestPlan(['maester', 'archmaester'])).toBe('archmaester');
    expect(bestPlan(['grand_maester'])).toBe('grand_maester');
    expect(bestPlan(['nonsense'])).toBeNull();
    expect(bestPlan([])).toBeNull();
  });
});

describe('the seeded models', () => {
  it('can call tools, every one of them', () => {
    // Every Samwell surface hands the model tool definitions, so a model that
    // cannot call them is not a choice, it is a broken conversation.
    for (const model of CLOUD_MODEL_CATALOG) {
      expect(model.capabilities).toContain('tools');
    }
  });

  it('are all priced, so an unpriced answer has a rate to be charged at', () => {
    for (const model of CLOUD_MODEL_CATALOG) {
      expect(model.inputPricePerMillion).toBeGreaterThan(0);
      expect(model.outputPricePerMillion).toBeGreaterThan(0);
    }
  });
});

describe('monthly grant', () => {
  const plan = CREDIT_PLANS.grand_maester;

  it('adds the grant on top of a small leftover', () => {
    const result = applyMonthlyGrant(1_840, plan);
    expect(result.balance).toBe(11_840);
    expect(result.granted).toBe(10_000);
    expect(result.expired).toBe(0);
  });

  it('caps the rollover and records what was written off', () => {
    const result = applyMonthlyGrant(9_000, plan);
    expect(result.balance).toBe(plan.rolloverCap + plan.monthlyCredits);
    expect(result.expired).toBe(9_000 - plan.rolloverCap);
  });

  it('carries exactly the cap without expiring anything', () => {
    const result = applyMonthlyGrant(plan.rolloverCap, plan);
    expect(result.expired).toBe(0);
    expect(result.balance).toBe(plan.rolloverCap + plan.monthlyCredits);
  });

  it('treats a negative balance as nothing carried', () => {
    const result = applyMonthlyGrant(-50, plan);
    expect(result.balance).toBe(plan.monthlyCredits);
    expect(result.expired).toBe(0);
  });
});

describe('readSamwellBrain', () => {
  it('reads the model and its name', () => {
    expect(readSamwellBrain({ modelId: 'anthropic/claude-haiku-5.5', label: 'Claude Haiku 5.5' })).toEqual({
      modelId: 'anthropic/claude-haiku-5.5',
      label: 'Claude Haiku 5.5',
    });
  });

  it('is null for anything else', () => {
    for (const value of [undefined, null, 'x', {}, { modelId: 'a' }, { modelId: 'a', label: '' }]) {
      expect(readSamwellBrain(value)).toBeNull();
    }
  });
});
