/**
 * Who may ask for a small model call (a chat's title, a highlight's tags, a
 * goal's takeaway).
 *
 * These cost the house a paid call each and are not charged to the reader's
 * neurons, so they are held to the same line as a chat turn: somebody with a
 * plan. Without it a free account, which anybody can make, could loop on them
 * for as long as it liked. On top of that a rate per account, because a plan
 * is no reason to ask thousands of times a minute.
 */
import { HTTPException } from 'hono/http-exception';

import { readEntitlement } from './billing.js';
import { NO_SUBSCRIPTION } from './chat/admission.js';
import { createRateLimiter } from './rate-limit.js';

const calls = createRateLimiter({ limit: 30, windowMs: 60_000 });

export async function admitUtilityCall(accountId: string): Promise<void> {
  const entitlement = await readEntitlement(accountId);
  if (!entitlement?.plan) {
    throw new HTTPException(402, { res: Response.json(NO_SUBSCRIPTION, { status: 402 }) });
  }
  const { allowed, retryAfterMs } = calls.take(accountId);
  if (!allowed) {
    throw new HTTPException(429, {
      res: Response.json(
        { error: 'too_many_requests', message: 'Too many requests. Try again in a moment.' },
        { status: 429, headers: { 'Retry-After': String(Math.ceil(retryAfterMs / 1000)) } },
      ),
    });
  }
}
