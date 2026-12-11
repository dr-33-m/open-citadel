import { describe, expect, it } from 'vitest';

import { ENGINE_INFO } from '../engine-info';

describe('the on-device and cloud sheets', () => {
  it('keep the cloud\'s points short: two sentences at most', () => {
    for (const point of ENGINE_INFO.cloud.points) expect(point.split(/\s+/).length, point).toBeLessThanOrEqual(20);
  });

  it('say that every plan has the same brains, and that nothing sent is kept', () => {
    const cloud = ENGINE_INFO.cloud.points.join(' ');
    expect(cloud).toMatch(/same brains/);
    expect(cloud).toMatch(/stay on your phone/);
    expect(cloud).toMatch(/none of it is kept/);
  });

  it('have no em dashes', () => {
    for (const info of Object.values(ENGINE_INFO)) {
      for (const text of [info.title, ...info.points, info.notice?.body ?? '']) expect(text).not.toContain('—');
    }
  });
});
