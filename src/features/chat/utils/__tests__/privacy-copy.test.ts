import { describe, expect, it } from 'vitest';

import { PRIVACY_INFO } from '../privacy-copy';

describe('the privacy sheet', () => {
  it('keeps each point to a line', () => {
    for (const point of PRIVACY_INFO.points) expect(point.split(/\s+/).length, point).toBeLessThanOrEqual(14);
    expect(PRIVACY_INFO.notice?.body.split(/\s+/).length).toBeLessThanOrEqual(18);
  });

  it('still makes the promises: nothing kept, no training, and only counts on the server', () => {
    const said = PRIVACY_INFO.points.join(' ');
    expect(PRIVACY_INFO.title).toBe('Nothing you say is kept');
    expect(said).toMatch(/only what it needs to answer, then deletes it/);
    expect(said).toMatch(/never trains an AI/);
    expect(said).toMatch(/only counts the neurons/);
    expect(said).toMatch(/saved on this phone/);
  });

  it('owns up that a web search is outside it, and has no em dashes', () => {
    expect(PRIVACY_INFO.notice?.title).toBe('Web searches');
    const every = [PRIVACY_INFO.title, PRIVACY_INFO.line ?? '', ...PRIVACY_INFO.points, PRIVACY_INFO.notice?.body ?? ''];
    for (const text of every) expect(text).not.toContain('—');
  });
});
