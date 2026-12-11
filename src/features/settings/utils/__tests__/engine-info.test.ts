import { describe, expect, it } from 'vitest';

import { ENGINE_INFO } from '../engine-info';

describe('the on-device and cloud sheets', () => {
  it('keep the cloud\'s points to a line each', () => {
    for (const point of ENGINE_INFO.cloud.points) expect(point.split(/\s+/).length, point).toBeLessThanOrEqual(14);
  });

  it('say that every plan has the same brains, and that privacy is only what each answer needs', () => {
    const cloud = ENGINE_INFO.cloud.points.join(' ');
    expect(cloud).toMatch(/same brains/);
    expect(cloud).toMatch(/Only what he needs/);
  });

  it('have no em dashes', () => {
    for (const info of Object.values(ENGINE_INFO)) {
      for (const text of [info.title, ...info.points, info.notice?.body ?? '']) expect(text).not.toContain('—');
    }
  });
});
