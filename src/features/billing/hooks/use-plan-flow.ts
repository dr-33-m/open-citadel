import React from 'react';
import type { PlanId } from 'samwell-shared';

import { usePlanOfferFacts } from '@/features/billing/hooks/use-plan-facts';
import type { PlanSalePicker } from '@/features/billing/hooks/use-plan-sale';
import { PLAN_ICON } from '@/features/billing/utils/plan-icon';
import { planScreen, sizeRows } from '@/features/billing/utils/plan-offer-copy';
import type { Pitch } from '@/features/billing/utils/plan-pitch';
import { defaultSize, openingView, planReader, type PlanView } from '@/features/billing/utils/plan-reader';
import { storePrices } from '@/features/billing/utils/price';

/**
 * The paywall's state, wherever it is drawn: which of its two views it shows,
 * which size is chosen, and what to hand each piece. What any of it says is
 * `plan-offer-copy`'s; the selling is `usePlanSale`'s.
 *
 * A view is not moved away from: the sizes are their own sheet, opened over
 * the offer (`onShowSizes`), and not a second page inside it.
 *
 * Returns a group of props per piece: `header` for `PlanSheetHeader`, `offer`
 * for `PlanOffer`, `sizes` for `PlanSizes` and `commit` for `PlanCommit`.
 */
export function usePlanFlow({
  sale,
  pitch = 'mentor',
  wallLine,
  initialView,
  onShowSizes,
  onDismiss,
}: {
  sale: PlanSalePicker;
  /** Which half of the plan leads. */
  pitch?: Pitch;
  /** Why the paywall rose, said under the title in place of the pitch's own line. */
  wallLine?: string;
  initialView?: PlanView;
  /** Opens the sizes over the offer. Left out where there is nothing bigger to show. */
  onShowSizes?: () => void;
  /** NOT NOW, where the paywall can be put away. */
  onDismiss?: () => void;
}) {
  const facts = usePlanOfferFacts();
  // Not latched at mount: a plan read a moment late still opens the right view.
  const view = initialView ?? openingView(planReader(facts));
  const [picked, setPicked] = React.useState<PlanId | null>(null);
  const rows = sizeRows(facts);
  const selected = picked && rows.some((row) => !row.held && row.plan === picked) ? picked : defaultSize(facts);
  const buying: PlanId = view === 'offer' ? 'maester' : selected;
  const prices = storePrices(sale.packages);
  const screen = planScreen(facts, { view, selected, price: prices[buying] ?? null, pitch, wallLine });
  const failed = sale.failed && !sale.ready;
  const buy = screen.action;
  const packageToBuy = buy ? sale.packages[buy.plan] : undefined;

  return {
    view,
    /** The plan the button is about. */
    buying,
    header: { title: screen.title, line: screen.line },
    /** What the paywall's main view shows. */
    offer: { pitch, voices: sale.voices?.models ?? [] },
    /** Over its button: the price, or the way to ask the store again. */
    price: {
      price: prices.maester ?? null,
      showPrice: !facts.insider,
      failed,
      onRetry: sale.onRetry,
    },
    /** To the three sizes, or null where there is nothing bigger. */
    onMore: screen.more && onShowSizes ? onShowSizes : null,
    sizes: { rows, prices, selected, onSelect: setPicked, failed, onRetry: sale.onRetry },
    commit: {
      action: buy
        ? {
            label: buy.label,
            accessibilityLabel: buy.accessibilityLabel,
            icon: PLAN_ICON[buy.plan],
            loading: sale.busy === buy.plan,
            disabled: !packageToBuy || sale.busy !== null,
            onPress: () => {
              if (packageToBuy) sale.onChoose(buy.plan, packageToBuy);
            },
          }
        : null,
      note: screen.note,
      terms: screen.terms,
      dismiss: screen.dismiss && onDismiss ? { label: screen.dismiss, onPress: onDismiss } : null,
    },
  };
}
