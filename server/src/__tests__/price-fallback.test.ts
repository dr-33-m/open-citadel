import type { StreamChunk } from '@tanstack/ai';
import { describe, expect, it } from 'vitest';

import { isPriceRefusal } from '../chat/price-fallback.js';

const error = (message: string, code?: number) =>
  ({ type: 'RUN_ERROR', message, ...(code && { rawEvent: { code, message } }) }) as unknown as StreamChunk;

describe('isPriceRefusal', () => {
  it('is a 404, which is how OpenRouter says nothing is eligible', () => {
    expect(isPriceRefusal(error('No allowed providers are available', 404))).toBe(true);
  });

  it('is anything that names the ceiling', () => {
    expect(isPriceRefusal(error('No endpoints under max_price', 400))).toBe(true);
    expect(isPriceRefusal(error('Max price too low'))).toBe(true);
  });

  it('is not an outage, a rate limit or our own account running dry', () => {
    expect(isPriceRefusal(error('Provider returned error', 502))).toBe(false);
    expect(isPriceRefusal(error('Rate limited', 429))).toBe(false);
    expect(isPriceRefusal(error('Insufficient credits', 402))).toBe(false);
  });

  it('is not an ordinary chunk', () => {
    expect(isPriceRefusal({ type: 'RUN_FINISHED' } as unknown as StreamChunk)).toBe(false);
  });
});
