/**
 * What a plan upgrade inside a billing period is worth in neurons.
 *
 * Google Play charges the difference between the plans for the rest of the
 * period at once, and keeps the billing date (replacement mode
 * CHARGE_PRORATED_PRICE). The period's end does not move, so the monthly grant,
 * which is keyed by that end, has already been given and a plain renewal-style
 * grant would add nothing until the next one. The reader would have paid now
 * and see the same balance.
 *
 * So the upgrade grants the same share of the difference that the store
 * charged for it: the bigger plan's month minus the smaller plan's, times the
 * share of the month still to run. A full difference would let somebody
 * upgrade on the last day for a few cents and cancel before the full price
 * renews.
 *
 * The App Store starts a new period on an upgrade, which is an ordinary grant
 * for a new period and never comes through here.
 *
 * Pure, so the arithmetic can be tested on its own.
 */
import { planRank, type CreditPlan, type PlanId } from 'samwell-shared';

/** A month, for the share left. Play's cycles run 28 to 31 days; a day over costs nobody anything. */
export const UPGRADE_MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The month to share by: `BILLING_MONTH_MS` where it is set to a positive
 * number, otherwise thirty days. Only a test environment sets it, because
 * RevenueCat's Test Store runs a month in five minutes and a share of thirty
 * days would round every upgrade there to nothing.
 */
export function monthMsFrom(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : UPGRADE_MONTH_MS;
}

/** True where `to` is a bigger plan than `from`, the only change that adds neurons. */
export function isUpgrade(from: PlanId | null, to: PlanId): boolean {
  return from != null && planRank(to) > planRank(from);
}

/**
 * The neurons an upgrade adds now: the difference between the two plans'
 * months, for the share of the month that is left. Whole neurons, rounded down,
 * and never more than the difference or less than nothing.
 */
export function upgradeCredits(
  from: CreditPlan,
  to: CreditPlan,
  remainingMs: number,
  monthMs: number = UPGRADE_MONTH_MS,
): number {
  const difference = Math.max(0, to.monthlyCredits - from.monthlyCredits);
  const share = Math.min(1, Math.max(0, remainingMs / monthMs));
  return Math.floor(difference * share);
}

/** The ledger row's id: one grant for one change, whoever reports it and however often. */
export function upgradeGrantId(accountId: string, periodEndMs: number, from: PlanId, to: PlanId): string {
  return `upgrade:${accountId}:${periodEndMs}:${from}:${to}`;
}
