import React from 'react';
import { View } from 'react-native';

import { PitchBody } from '@/features/billing/components/pitch-body';
import { PlanCommit } from '@/features/billing/components/plan-commit';
import { PlanOfferFooter } from '@/features/billing/components/plan-offer-footer';
import { PlanOfferHeader } from '@/features/billing/components/plan-offer-header';
import { PlanSheetHeader } from '@/features/billing/components/plan-sheet-header';
import { PlanSizes } from '@/features/billing/components/plan-sizes';
import { usePlanFlow } from '@/features/billing/hooks/use-plan-flow';
import type { PlanSalePicker } from '@/features/billing/hooks/use-plan-sale';
import type { Pitch } from '@/features/billing/utils/plan-pitch';

/**
 * The paywall drawn on a page rather than in a sheet: Samwell's cloud panel
 * in Settings, and the Cloud reading voice, for a reader without a plan.
 *
 * The same pieces as `PlansSheet`, with the price and the button straight
 * under what they buy, since the page scrolls as one.
 *
 * A container: the state is `usePlanFlow`'s.
 */
export function PlanPicker({
  pitch = 'mentor',
  sale,
  onAccount,
  onInsiderCode,
}: {
  /** Which half of the plan leads. */
  pitch?: Pitch;
  sale: PlanSalePicker;
  /** Sign in instead: for somebody whose account already holds a plan. */
  onAccount?: () => void;
  /** Redeem an insider code instead. */
  onInsiderCode?: () => void;
}) {
  const flow = usePlanFlow({ sale, pitch });

  if (flow.view !== 'offer') {
    return (
      <View className="gap-4">
        <PlanSheetHeader {...flow.header} />
        <PlanSizes {...flow.sizes} />
        <PlanCommit {...flow.commit} />
      </View>
    );
  }

  return (
    <View className="gap-8 pt-4">
      <PlanOfferHeader {...flow.header} />
      <PitchBody {...flow.offer} />
      <PlanOfferFooter
        {...flow.offer}
        {...flow.commit}
        price={flow.price}
        onMore={flow.onMore}
        waysIn={{
          onRestore: sale.onRestore,
          restoring: sale.busy === 'restore',
          disabled: sale.busy !== null,
          onAccount,
          onInsiderCode,
        }}
      />
    </View>
  );
}
