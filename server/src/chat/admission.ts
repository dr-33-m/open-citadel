/**
 * Whether a billed turn may start.
 *
 * It needs a plan and a neuron to spend. What it may cost is then held while it
 * runs (`hold.ts`), what it did cost is charged when it ends (`metering.ts`),
 * and what the router may pick is capped by what is left (`price-ceiling.ts`).
 */
import { CREDIT_PLANS, creditValueUsd, type PlanId } from 'samwell-shared';

import { peekCredits, readEntitlement } from '../billing.js';

export const NO_SUBSCRIPTION = { error: 'no_subscription', message: 'Subscribe to talk with Samwell Cloud.' };

export const OUT_OF_NEURONS = { error: 'insufficient_credits', required: 1, available: 0 };

export type Admission =
  | { creditValue: number; plan: PlanId }
  /** Always a 402, which the app words as out of neurons and offers more. */
  | { refusal: Record<string, unknown> };

export function judgeTurn(plan: PlanId | null | undefined, available: number): Admission {
  if (!plan) return { refusal: NO_SUBSCRIPTION };
  if (available < 1) return { refusal: OUT_OF_NEURONS };
  return { plan, creditValue: creditValueUsd(CREDIT_PLANS[plan]) };
}

export async function admitTurn(accountId: string): Promise<Admission> {
  // First, because it asks the store about a subscription it has not heard of.
  const entitlement = await readEntitlement(accountId);
  const available = entitlement?.plan ? ((await peekCredits(accountId))?.available ?? 0) : 0;
  return judgeTurn(entitlement?.plan, available);
}
