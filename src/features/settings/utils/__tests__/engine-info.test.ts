import { describe, expect, it } from 'vitest';

import { ENGINE_INFO } from '../engine-info';

describe('the on-device and cloud sheets', () => {
  it('keep each point to a line', () => {
    for (const info of Object.values(ENGINE_INFO)) {
      for (const point of info.points) expect(point.split(/\s+/).length, point).toBeLessThanOrEqual(14);
    }
  });

  it('say that every plan has the same brains, and that nothing sent is kept', () => {
    const cloud = ENGINE_INFO.cloud.points.join(' ');
    expect(cloud).toMatch(/same brains/);
    expect(cloud).toMatch(/stay on your phone/);
    expect(cloud).toMatch(/Nothing sent is kept/);
  });

  it('have no em dashes', () => {
    for (const info of Object.values(ENGINE_INFO)) {
      for (const text of [info.title, ...info.points, info.notice?.body ?? '']) expect(text).not.toContain('—');
    }
  });
});
