import { describe, expect, it } from 'vitest';

import { isCloudUrl } from '@/lib/network/cloud-url';

const BASE = 'https://cloud.example.com';

describe('isCloudUrl', () => {
  it('takes the cloud itself and anything under it', () => {
    for (const url of [BASE, `${BASE}/`, `${BASE}/health`, `${BASE}?x=1`, `${BASE}#top`, `${BASE}/billing/me?x=1`]) {
      expect(isCloudUrl(url, BASE)).toBe(true);
    }
  });

  it('refuses a host that only starts with the same letters', () => {
    for (const url of [
      `${BASE}.attacker.example/x`,
      `${BASE}@attacker.example/`,
      `${BASE}:8443/x`,
      `${BASE}evil.example`,
      'https://cloud.example.org/x',
      'http://cloud.example.com/x',
    ]) {
      expect(isCloudUrl(url, BASE)).toBe(false);
    }
  });

  it('is never the cloud when there is no cloud', () => {
    expect(isCloudUrl('https://anything.example/', '')).toBe(false);
  });
});
