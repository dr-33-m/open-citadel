import { CLOUD_MODEL_CATALOG } from 'samwell-shared';
import { describe, expect, it, vi } from 'vitest';

import { estimateTurnCredits, holdSize } from '../chat/hold.js';
import { createSpendWatch, spentSoFar } from '../chat/spend.js';

const HAIKU = 'anthropic/claude-haiku-5.5-20261007';
const said = (id: string, extra: object = {}) => JSON.stringify({ id, model: HAIKU, choices: [{ delta: { content: 'word' } }], ...extra });
const none = async () => null;

describe('what a stopped request came to', () => {
  it('is nothing when no brain had begun', async () => {
    const watch = createSpendWatch();
    watch.see('[DONE]');
    watch.see('{"error":{"code":500}}');
    expect(await spentSoFar({ watch, promptTokens: 1_000, catalogue: CLOUD_MODEL_CATALOG, lookup: none })).toBeNull();
  });

  it('adds the cost of the steps that finished to the record of the one that did not', async () => {
    const watch = createSpendWatch();
    watch.see(said('gen-1'));
    watch.see(said('gen-1', { usage: { cost: 0.01 } }));
    watch.see(said('gen-2'));
    const lookup = vi.fn(async () => 0.002);
    const spent = await spentSoFar({ watch, promptTokens: 1_000, catalogue: CLOUD_MODEL_CATALOG, lookup });
    expect(spent!.costUsd).toBeCloseTo(0.012);
    expect(spent!.modelId).toBe(HAIKU);
    expect(lookup.mock.calls).toEqual([['gen-2']]);
  });

  it('counts a reply once, whether its header or its words named it first', async () => {
    const lookup = vi.fn(async () => 0.002);
    for (const header of ['gen-1', 'other-name']) {
      const watch = createSpendWatch();
      watch.open(header);
      watch.see(said('gen-1'));
      watch.see(said('gen-1'));
      expect(watch.generations()).toEqual([{ id: 'gen-1', model: HAIKU, costUsd: null, events: 2 }]);
      expect((await spentSoFar({ watch, promptTokens: 1_000, catalogue: CLOUD_MODEL_CATALOG, lookup }))!.costUsd).toBe(0.002);
    }
  });

  it('guesses nothing for a reply that had not begun and has no record', async () => {
    const watch = createSpendWatch();
    watch.open('gen-1');
    expect(await spentSoFar({ watch, promptTokens: 10_000, catalogue: CLOUD_MODEL_CATALOG, lookup: none })).toEqual({ costUsd: 0, modelId: null });
  });

  it('prices what was sent and written when there is no record of it', async () => {
    const watch = createSpendWatch();
    for (let i = 0; i < 200; i += 1) watch.see(said('gen-1'));
    const spent = await spentSoFar({ watch, promptTokens: 10_000, catalogue: CLOUD_MODEL_CATALOG, lookup: none });
    expect(spent!.costUsd).toBeGreaterThan(0);
    expect(spent!.costUsd).toBeLessThan(0.02);
  });
});

describe('what a turn holds', () => {
  it('grows with the conversation', () => {
    const small = estimateTurnCredits(1_000, 0.0008, CLOUD_MODEL_CATALOG);
    expect(estimateTurnCredits(60_000, 0.0008, CLOUD_MODEL_CATALOG)).toBeGreaterThan(small);
    expect(small).toBeGreaterThan(1);
  });

  it('is never all of what is left, unless what is left is one', () => {
    expect(holdSize(100, 2_500)).toBe(100);
    expect(holdSize(100, 40)).toBe(30);
    expect(holdSize(100, 1)).toBe(1);
  });
});
