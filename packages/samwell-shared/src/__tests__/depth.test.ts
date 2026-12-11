import { describe, expect, it } from 'vitest';

import { DEPTH_COST_TIER, DEPTH_PROP, readDepth } from '../depth';

describe('readDepth', () => {
  it('reads Deep, and calls everything else Everyday', () => {
    expect(readDepth({ [DEPTH_PROP]: 'deep' })).toBe('deep');
    expect(readDepth({ [DEPTH_PROP]: 'everyday' })).toBe('everyday');
    for (const odd of [undefined, null, {}, 'deep', { [DEPTH_PROP]: 'DEEP' }, { [DEPTH_PROP]: 3 }]) {
      expect(readDepth(odd)).toBe('everyday');
    }
  });

  it('sends Everyday on the cheaper setting and Deep on the higher one', () => {
    expect(DEPTH_COST_TIER).toEqual({ everyday: 'low', deep: 'high' });
  });
});
