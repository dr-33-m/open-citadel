import React from 'react';
import { View } from 'react-native';

import { PitchBody } from '@/features/billing/components/pitch-body';
import { PlanOfferFooter } from '@/features/billing/components/plan-offer-footer';
import { PlanOfferHeader } from '@/features/billing/components/plan-offer-header';
import { PlanSizesSheet } from '@/features/billing/components/plan-sizes-sheet';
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
  // All plans: a sheet over the page, so the page itself never turns into a list.
  const [sizesOpen, setSizesOpen] = React.useState(false);
  const showSizes = React.useCallback(() => setSizesOpen(true), []);
  const closeSizes = React.useCallback(() => setSizesOpen(false), []);
  const flow = usePlanFlow({ sale, pitch, onShowSizes: showSizes });

  return (
    // Takes the page's height, so the footer can sit at the bottom, where the
    // thumb is, and the benefits have the room between.
    <View className="grow gap-8 pt-4">
      <PlanOfferHeader {...flow.header} />
      <PitchBody {...flow.offer} />
      <View className="mt-auto">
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
      {/* `nested`: on the reader's voice sheet this rises over it. */}
      <PlanSizesSheet visible={sizesOpen} onClose={closeSizes} nested />
    </View>
  );
}
