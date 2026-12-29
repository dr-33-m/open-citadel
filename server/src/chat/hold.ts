/**
 * Holding neurons for a turn while it runs.
 *
 * Nobody knows what a turn will cost until it ends, so what is held is a
 * guess: what it sends, and a typical reply, at the dearest brain's price. The
 * hold is swapped for the real cost at the end (`metering.ts`). Without it,
 * several turns started together each saw the whole balance and spent it.
 *
 * A guess must never refuse somebody who can pay. So it is capped at a share of
 * what is free: a reader down to their last few still gets an answer, from a
 * lighter brain (`price-ceiling.ts`), and something is left for the reply to be
 * read aloud or a tag to be suggested while the turn is going.
 */
import { costToCredits, FORECAST_WORKLOAD, modelCostUsd, resolveCachedTokens, type CloudModelOption } from 'samwell-shared';

import { peekCredits, reserveCredits } from '../billing.js';
import { CACHED_SHARE, dearestPricing } from './charge.js';
import { CEILING_REPLY_TOKENS } from './price-ceiling.js';

/** The most of what is free that one turn may hold. */
const SHARE = 0.75;

/** What a turn of this size might cost, in neurons. */
export function estimateTurnCredits(promptTokens: number, creditValue: number, catalogue: CloudModelOption[]): number {
  const inputTokens = Math.max(promptTokens, FORECAST_WORKLOAD.inputTokens);
  const costUsd = modelCostUsd(dearestPricing(catalogue), {
    inputTokens,
    cachedInputTokens: resolveCachedTokens(inputTokens, null, CACHED_SHARE),
    outputTokens: CEILING_REPLY_TOKENS,
  });
  return costToCredits(costUsd, creditValue);
}

export function holdSize(estimate: number, available: number): number {
  return Math.max(1, Math.min(estimate, Math.floor(available * SHARE)));
}

/**
 * Holds what this turn may cost, and answers what was free before it, or null
 * when nothing is. Another turn can take the room between the look and the
 * hold; the hold is then sized again from what that one left.
 */
export async function holdForTurn(args: { accountId: string; usageEventId: string; estimate: number }): Promise<number | null> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const available = (await peekCredits(args.accountId))?.available ?? 0;
    if (available < 1) return null;
    const held = await reserveCredits({
      accountId: args.accountId,
      usageEventId: args.usageEventId,
      credits: holdSize(args.estimate, available),
    });
    if (held.allowed) return available;
    if (held.reason === 'no_subscription') return null;
  }
  return null;
}
