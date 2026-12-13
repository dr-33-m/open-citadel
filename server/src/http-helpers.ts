import { createHash, timingSafeEqual } from 'node:crypto';

import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

import { clientAddress, createRateLimiter } from './rate-limit.js';

export function requireOpenRouterKey(): void {
  if (!process.env.OPENROUTER_API_KEY) {
    throw new HTTPException(500, {
      message: 'OPENROUTER_API_KEY is not configured on the server.',
    });
  }
}

/**
 * Admin calls are rare and made by hand, so a caller that makes many is
 * guessing. Counted before the key is looked at, so a guess that lands after
 * the limit is refused all the same.
 */
const adminCalls = createRateLimiter({ limit: 30, windowMs: 60_000 });

/** Equal secrets, compared in time that does not depend on where they differ. */
function sameSecret(provided: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest();
  return timingSafeEqual(digest(provided), digest(expected));
}

/** Moved here from `index.ts` so the insider admin route can share it. */
export function requireAdminKey(c: Context): void {
  if (!process.env.ADMIN_API_KEY) {
    throw new HTTPException(500, {
      message: 'ADMIN_API_KEY is not configured on the server.',
    });
  }
  if (!adminCalls.take(clientAddress(c)).allowed) {
    throw new HTTPException(429, { message: 'Too many admin requests. Try again in a minute.' });
  }
  const provided = c.req.header('x-admin-key');
  if (!provided || !sameSecret(provided, process.env.ADMIN_API_KEY)) {
    throw new HTTPException(401, { message: 'Invalid or missing x-admin-key header.' });
  }
}
