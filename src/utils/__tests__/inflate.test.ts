import { deflateRawSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { inflateCapped } from '@/utils/inflate';

describe('inflateCapped', () => {
  it('gives back exactly what was packed, across many pieces', () => {
    const data = new Uint8Array(500_000).map((_, i) => (i * 31) % 251);
    expect(Buffer.from(inflateCapped(deflateRawSync(data))).equals(Buffer.from(data))).toBe(true);
    expect(inflateCapped(deflateRawSync(new Uint8Array(0))).length).toBe(0);
  });

  it('stops at the cap, however small the file was', () => {
    const packed = deflateRawSync(new Uint8Array(20_000_000));
    expect(packed.length).toBeLessThan(50_000);
    expect(() => inflateCapped(packed, 1_000_000)).toThrow('more than a book could hold');
  });

  it('refuses damaged data', () => {
    expect(() => inflateCapped(new Uint8Array([255, 255, 255, 255]))).toThrow();
  });
});
