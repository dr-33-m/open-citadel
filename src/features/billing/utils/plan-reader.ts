/**
 * Who is looking at the paywall, and where that puts them: which view it
 * opens on and which size is chosen before anything is tapped. What it then
 * says to them is `plan-offer-copy`.
 *
 * Pure, so it can be tested on its own.
 */
import { CREDIT_PLANS, neuronsLeft, PLAN_ORDER, planRank, type CreditBalance, type PlanId } from 'samwell-shared';

import { insiderEndsAt } from '@/features/billing/utils/insider';
import { formatSubscriptionDate, formatTermDate } from '@/features/billing/utils/subscription-lifecycle';
import type { SubscriptionLifecycle } from '@/services/purchase-lifecycle';

/** Below this share of the grant, the reader is running low. */
export const LOW_SHARE = 0.1;

export function isLow(left: number, grant: number): boolean {
  return grant > 0 && left <= grant * LOW_SHARE;
}

/** The next size up, or null on the largest. */
export function biggerPlan(plan: PlanId): PlanId | null {
  return PLAN_ORDER[planRank(plan) + 1] ?? null;
}

/** "Grand Maester Samwell" where there is room only for the title: "Grand Maester". */
export function tierName(plan: PlanId): string {
  return CREDIT_PLANS[plan].label.replace(/ Samwell$/, '');
}

/** The two views of the paywall: Maester alone, and the three sizes. */
export type PlanView = 'offer' | 'sizes';

/** Who is looking. `top` holds the largest plan, so there is nothing to sell them. */
export type PlanReader = 'new' | 'low' | 'holder' | 'top' | 'insider';

export interface PlanOfferFacts {
  /** The plan held, or null for none. */
  plan: PlanId | null;
  insider: boolean;
  /** Neurons left. */
  left: number;
  grant: number;
  /** When the month renews, or an insider plan ends: "10 Jan". Null when unknown. */
  until: string | null;
  /** The store will not renew it, so `until` is when it ends. */
  ending: boolean;
}

/** The facts, from what the subscription store holds. */
export function planOfferFacts({
  plan,
  balance,
  lifecycle,
}: {
  plan: PlanId | null;
  balance: CreditBalance;
  lifecycle: SubscriptionLifecycle | null;
}): PlanOfferFacts {
  const insider = plan !== null && balance.source === 'insider';
  // The store's word only counts when it is about the plan held.
  const current = !insider && lifecycle?.plan === plan ? lifecycle : null;
  return {
    plan,
    insider,
    left: neuronsLeft(balance),
    grant: Math.max(0, balance.grant),
    until: insider
      ? formatTermDate(insiderEndsAt(balance))
      : formatSubscriptionDate(current?.expiresAt ?? balance.periodEndsAt),
    ending: current?.willRenew === false,
  };
}

export function planReader(facts: PlanOfferFacts): PlanReader {
  if (!facts.plan) return 'new';
  if (facts.insider) return 'insider';
  if (!biggerPlan(facts.plan)) return 'top';
  return isLow(facts.left, facts.grant) ? 'low' : 'holder';
}

/** A reader on a bought plan is here for more, so they land on the sizes. */
export function openingView(reader: PlanReader): PlanView {
  return reader === 'new' || reader === 'insider' ? 'offer' : 'sizes';
}

/** The size chosen before anything is tapped: Maester to buy, the next one up to move to. */
export function defaultSize(facts: PlanOfferFacts): PlanId {
  if (!facts.plan) return 'maester';
  return biggerPlan(facts.plan) ?? facts.plan;
}
