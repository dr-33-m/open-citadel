import { describe, expect, it } from 'vitest';

import { TRANSCRIBE_INFO } from '../transcribe-info';

describe('the transcript sheet', () => {
  it('keeps each point to a line', () => {
    for (const point of TRANSCRIBE_INFO.points) expect(point.split(/\s+/).length, point).toBeLessThanOrEqual(14);
  });

  it('still says what is charged, and that nothing is when it fails', () => {
    const said = TRANSCRIBE_INFO.points.join(' ');
    expect(said).toMatch(/charged the real cost/);
    expect(said).toMatch(/nothing is charged/);
  });

  it('has no em dashes', () => {
    for (const text of [TRANSCRIBE_INFO.title, TRANSCRIBE_INFO.line ?? '', ...TRANSCRIBE_INFO.points]) expect(text).not.toContain('—');
  });
});
