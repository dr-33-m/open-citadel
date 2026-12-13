/**
 * Whether a reader who has run out is offered more, this time.
 *
 * The offer comes at the moment it is needed, a chat turn refused for lack of
 * Neurons, and at most once in a billing period: somebody who has seen it and
 * said not now is not asked again until their month renews. The quiet MORE
 * NEURONS under the credit meter is theirs to press whenever they like.
 *
 * Pure, so it can be tested on its own.
 */
import type { PlanId } from 'samwell-shared';

import { biggerPlan } from '@/features/billing/utils/plan-reader';

/**
 * The period an offer would belong to, or null when there is nothing to
 * offer: no plan, or already the largest.
 */
export function offerPeriod(plan: PlanId | null, periodEndsAt: string | null): string | null {
  if (!plan || !biggerPlan(plan)) return null;
  return periodEndsAt ?? plan;
}

export function shouldOffer(period: string | null, offeredFor: string | null): period is string {
  return period !== null && period !== offeredFor;
}
