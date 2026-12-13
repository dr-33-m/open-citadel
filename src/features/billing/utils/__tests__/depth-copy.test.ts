import { DEPTHS } from 'samwell-shared';
import { describe, expect, it } from 'vitest';

import { DEPTH_CHOICES, DEPTH_INFO, DEPTH_LABEL } from '../depth-copy';

describe('the depth switch', () => {
  it('offers every depth once, and has a sheet for each', () => {
    expect(DEPTH_CHOICES.map((choice) => choice.value)).toEqual([...DEPTHS]);
    for (const depth of DEPTHS) expect(DEPTH_INFO[depth].points.length).toBeGreaterThan(0);
  });

  it('is honest that Deep costs more, on the chip and in its sheet', () => {
    expect(DEPTH_CHOICES.find((choice) => choice.value === 'deep')?.detail).toMatch(/NEURONS/);
    expect(DEPTH_INFO.deep.points.join(' ')).toMatch(/times the neurons/);
  });

  it('keeps the switch to a name and one short fact', () => {
    for (const choice of DEPTH_CHOICES) expect((choice.detail ?? '').length).toBeLessThanOrEqual(16);
  });

  it('talks of his brains, never of models', () => {
    const every = Object.values(DEPTH_INFO).flatMap((info) => [info.title, info.line ?? '', ...info.points]);
    for (const text of every) expect(text).not.toMatch(/\bmodels?\b/i);
  });

  it('has no em dashes', () => {
    const every = [
      DEPTH_LABEL,
      ...DEPTH_CHOICES.flatMap((c) => [c.label, c.detail ?? '']),
      ...Object.values(DEPTH_INFO).flatMap((info) => [info.label, info.title, info.line ?? '', ...info.points]),
    ];
    for (const text of every) expect(text).not.toContain('—');
  });
});
