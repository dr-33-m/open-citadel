import { DEPTHS } from 'samwell-shared';
import { describe, expect, it } from 'vitest';

import { DEPTH_ABOUT, DEPTH_CHOICES, DEPTH_LABEL } from '../depth-copy';

describe('the depth switch', () => {
  it('offers every depth once, and says what each is for', () => {
    expect(DEPTH_CHOICES.map((choice) => choice.value)).toEqual([...DEPTHS]);
    for (const depth of DEPTHS) expect(DEPTH_ABOUT[depth].length).toBeGreaterThan(0);
  });

  it('is honest that Deep costs more', () => {
    expect(DEPTH_ABOUT.deep).toMatch(/times the neurons/);
    expect(DEPTH_CHOICES.find((choice) => choice.value === 'deep')?.detail).toMatch(/NEURONS/);
  });

  it('has no em dashes', () => {
    const every = [DEPTH_LABEL, ...Object.values(DEPTH_ABOUT), ...DEPTH_CHOICES.flatMap((c) => [c.label, c.detail ?? ''])];
    for (const text of every) expect(text).not.toContain('—');
  });
});
