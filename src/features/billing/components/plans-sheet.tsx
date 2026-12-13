import React from 'react';
import { View } from 'react-native';

import { FitSheet } from '@/components/fit-sheet';
import { InsiderCodeSheet } from '@/features/billing/components/insider-code-sheet';
import { PitchBody } from '@/features/billing/components/pitch-body';
import { PlanOfferFooter } from '@/features/billing/components/plan-offer-footer';
import { PlanOfferHeader } from '@/features/billing/components/plan-offer-header';
import { PlanSizesSheet } from '@/features/billing/components/plan-sizes-sheet';
import { useOpeningView } from '@/features/billing/hooks/use-plan-facts';
import { useOpenings } from '@/features/billing/hooks/use-openings';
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

  return <OfferSheet visible={visible} onClose={onClose} onActivated={onActivated} nested={nested} {...body} />;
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

/** Around the offer, inside the pinned header and footer. */
const OFFER = { paddingHorizontal: 24, paddingVertical: 16 } as const;

/**
 * Built the first time it is asked for, then fresh at every opening, so the
 * sale (and what it has already reported) is not carried from the last one.
 */
function OfferSheet(props: PlansSheetProps) {
  const openings = useOpenings(props.visible);
  if (openings === 0) return null;
  return <OfferSheetBody key={openings} {...props} />;
}

/**
 * A header, the offer, and the pinned commit, in a sheet as tall as they are:
 * three voices or four benefits need no more room than they take, and the
 * price and button sit right under them, not at the bottom of a screen.
 */
function OfferSheetBody({ visible, onClose, nested = false, ...body }: PlansSheetProps) {
  // All plans: its own sheet over this one, so the offer never turns into a list.
  const [sizesOpen, setSizesOpen] = React.useState(false);
  const showSizes = React.useCallback(() => setSizesOpen(true), []);
  const closeSizes = React.useCallback(() => setSizesOpen(false), []);
  const { flow, waysIn, insiderSheet } = usePlansSheet({ ...body, onClose, open: visible, onShowSizes: showSizes });

  return (
    <>
      <FitSheet
        visible={visible}
        onClose={onClose}
        heightRatio={0.9}
        header={
          <View className="px-6">
            <PlanOfferHeader {...flow.header} />
          </View>
        }
        contentStyle={OFFER}
        footer={
          <View className="px-6 pt-3">
            <PlanOfferFooter {...flow.offer} {...flow.commit} price={flow.price} onMore={flow.onMore} waysIn={waysIn} />
          </View>
        }
        stackBehavior={nested ? 'push' : undefined}
      >
        <PitchBody {...flow.offer} />
      </FitSheet>
      <InsiderCodeSheet {...insiderSheet} nested />
      <PlanSizesSheet visible={sizesOpen} onClose={closeSizes} nested />
    </>
  );
}
