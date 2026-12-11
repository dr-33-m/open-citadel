import React from 'react';
import { View } from 'react-native';

import { PageFade } from '@/components/scroll-fades';
import { Sheet } from '@/components/ui/sheet';
import { InsiderCodeSheet } from '@/features/billing/components/insider-code-sheet';
import { PitchBody } from '@/features/billing/components/pitch-body';
import { PlanOfferFooter } from '@/features/billing/components/plan-offer-footer';
import { PlanOfferHeader } from '@/features/billing/components/plan-offer-header';
import { PlanSizesSheet } from '@/features/billing/components/plan-sizes-sheet';
import { useOpeningView } from '@/features/billing/hooks/use-plan-facts';
import { usePlansSheet } from '@/features/billing/hooks/use-plans-sheet';
import type { Pitch } from '@/features/billing/utils/plan-pitch';

export interface PlansSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Why the plans are on screen: said under the headline, in place of the pitch's own line. */
  line?: string;
  /** A plan is active: the sheet has closed itself, and the wall behind it can go. */
  onActivated?: () => void;
  /** Which half of the plan leads: the voices, where a voice is what the wall was. */
  pitch?: Pitch;
  /**
   * Opened from inside another sheet (the reader's voice sheet). It then
   * rises over that sheet instead of replacing it, which would unmount this.
   */
  nested?: boolean;
}

/**
 * The paywall, raised where the wall is.
 *
 * Wherever a missing plan, or an empty balance, stops somebody, this rises
 * over that screen, takes the payment, and goes away, leaving them where they
 * were with the wall gone. Settings draws the same pieces on its own page
 * (`PlanPicker`).
 */
export function PlansSheet({ visible, onClose, nested = false, onActivated, ...body }: PlansSheetProps) {
  // Somebody on a plan is here for more, which is the sizes, in a sheet of their own.
  const view = useOpeningView();
  if (view === 'sizes') {
    return <PlanSizesSheet visible={visible} onClose={onClose} onActivated={onActivated} nested={nested} />;
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      fixedHeightRatio={0.9}
      scrollable
      contentPanning={false}
      stackBehavior={nested ? 'push' : undefined}
    >
      <PlansSheetBody onClose={onClose} onActivated={onActivated} {...body} />
    </Sheet>
  );
}

export type PlansSheetHandle = { open: () => void };

/**
 * `PlansSheet` holding its own open state, opened through a ref.
 *
 * For a screen too large to redraw for a sheet: with the state inside here,
 * opening the plans redraws this and nothing around it. Samwell's page is
 * hundreds of lines, and redrawing it in the frame the sheet starts to rise
 * is what makes a rise stutter on a slower phone.
 */
export function PlansSheetHost({
  ref,
  ...sheet
}: Omit<PlansSheetProps, 'visible' | 'onClose'> & { ref: React.Ref<PlansSheetHandle> }) {
  const [visible, setVisible] = React.useState(false);
  const close = React.useCallback(() => setVisible(false), []);
  React.useImperativeHandle(ref, () => ({ open: () => setVisible(true) }), []);
  return <PlansSheet visible={visible} onClose={close} {...sheet} />;
}

/** Inside the sheet, so it mounts with it. A header, what scrolls, and the pinned commit. */
function PlansSheetBody(props: Omit<PlansSheetProps, 'visible' | 'nested'>) {
  // All plans: its own sheet over this one, so the offer never turns into a list.
  const [sizesOpen, setSizesOpen] = React.useState(false);
  const showSizes = React.useCallback(() => setSizesOpen(true), []);
  const closeSizes = React.useCallback(() => setSizesOpen(false), []);
  const { flow, waysIn, insiderSheet } = usePlansSheet({ ...props, onShowSizes: showSizes });

  return (
    <>
      <View className="px-6">
        <PlanOfferHeader {...flow.header} />
      </View>
      <PageFade edges="both" surface="popover">
        <Sheet.ScrollView className="flex-1" contentContainerClassName="grow justify-center px-6 py-4">
          <PitchBody {...flow.offer} />
        </Sheet.ScrollView>
      </PageFade>
      <View className="px-6 pt-3">
        <PlanOfferFooter {...flow.offer} {...flow.commit} price={flow.price} onMore={flow.onMore} waysIn={waysIn} />
      </View>
      <InsiderCodeSheet {...insiderSheet} nested />
      <PlanSizesSheet visible={sizesOpen} onClose={closeSizes} nested />
    </>
  );
}
