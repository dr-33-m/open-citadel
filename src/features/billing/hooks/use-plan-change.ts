import React from 'react';
import type { PurchasesPackage } from 'react-native-purchases';
import type { CreditBalance, PlanId } from 'samwell-shared';

import { UPGRADE_ADDS_NOW } from '@/features/billing/hooks/use-plan-facts';
import { PLAN_ICON } from '@/features/billing/utils/plan-icon';
import { downgradeRows, downgradeScreen, planScreen, sizeRows } from '@/features/billing/utils/plan-offer-copy';
import { defaultSize, planOfferFacts } from '@/features/billing/utils/plan-reader';
import { storePrices } from '@/features/billing/utils/price';
import type { SubscriptionLifecycle } from '@/services/purchase-lifecycle';
import type { PurchaseOutcome } from '@/stores/subscription';

export type PlanChangeDirection = 'upgrade' | 'downgrade';

export interface PlanChangeInput {
  direction: PlanChangeDirection;
  plan: PlanId;
  balance: CreditBalance;
  lifecycle: SubscriptionLifecycle | null;
  packages: Partial<Record<PlanId, PurchasesPackage>>;
  /** The store would not give its prices. */
  failed: boolean;
  onRetry: () => void;
  /** Something is already being bought, restored or opened. */
  busy: boolean;
  onChoose: (plan: PlanId, packageToBuy: PurchasesPackage) => Promise<PurchaseOutcome>;
  /** Where the back row leads, in capitals. */
  backLabel: string;
  onBack: () => void;
  /** The change went through, or was scheduled. */
  onDone: () => void;
}

/**
 * Changing a plan from the manage sheet: the same sizes the paywall draws,
 * upward or downward, with the choice and the purchase.
 */
export function usePlanChange(input: PlanChangeInput) {
  const { direction, plan, packages, failed, onRetry } = input;
  const [picked, setPicked] = React.useState<PlanId | null>(null);
  const [purchasing, setPurchasing] = React.useState(false);
  const facts = planOfferFacts({ ...input, upgradeAddsNow: UPGRADE_ADDS_NOW });
  const upgrading = direction === 'upgrade';
  const rows = upgrading ? sizeRows(facts) : downgradeRows(plan);
  const fallback = upgrading ? defaultSize(facts) : (rows[0]?.plan ?? plan);
  const selected = picked && rows.some((row) => !row.held && row.plan === picked) ? picked : fallback;
  const prices = storePrices(packages);
  const price = prices[selected] ?? null;
  const screen = upgrading
    ? planScreen(facts, { view: 'sizes', selected, price, wallLine: '' })
    : downgradeScreen(selected, price);
  const buy = screen.action;
  const packageToBuy = buy ? packages[buy.plan] : undefined;

  const purchase = async () => {
    if (!buy || !packageToBuy) return;
    setPurchasing(true);
    const outcome = await input.onChoose(buy.plan, packageToBuy);
    // A change that did not happen leaves the sheet open and working, so it
    // can be tried again without finding the way back in.
    if (outcome) input.onDone();
    else setPurchasing(false);
  };

  return {
    header: { title: screen.title, line: screen.line, back: input.backLabel, onBack: input.onBack },
    sizes: { rows, prices, selected, onSelect: setPicked, failed, onRetry },
    commit: {
      action: buy
        ? {
            label: buy.label,
            accessibilityLabel: buy.accessibilityLabel,
            icon: PLAN_ICON[buy.plan],
            loading: purchasing,
            disabled: !packageToBuy || input.busy,
            onPress: () => void purchase(),
          }
        : null,
      note: screen.note,
      terms: screen.terms,
      // The back row is the way out here.
      dismiss: null,
    },
  };
}
