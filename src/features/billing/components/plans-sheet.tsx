import React from 'react';
import { View } from 'react-native';

import { PageFade } from '@/components/scroll-fades';
import { Sheet } from '@/components/ui/sheet';
import { InsiderCodeSheet } from '@/features/billing/components/insider-code-sheet';
import { PlanCommit } from '@/features/billing/components/plan-commit';
import { PlanOffer } from '@/features/billing/components/plan-offer';
import { PlanSheetHeader } from '@/features/billing/components/plan-sheet-header';
import { PlanSizes } from '@/features/billing/components/plan-sizes';
import { PlanWaysIn } from '@/features/billing/components/plan-ways-in';
import { usePlansSheet } from '@/features/billing/hooks/use-plans-sheet';
import type { PlanView } from '@/features/billing/utils/plan-reader';
import type { PlanSpend } from '@/features/billing/utils/plan-spend';

export interface PlansSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Why the plans are on screen: the one line under the title, for somebody without one. */
  line: string;
  /** A plan is active: the sheet has closed itself, and the wall behind it can go. */
  onActivated?: () => void;
  /** The view it opens on. Left out, it follows who is looking. */
  initialView?: PlanView;
  /** The side the card's info sheet opens on: the voices, where a voice is what the wall was. */
  infoOpensOn?: PlanSpend;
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
export function PlansSheet({ visible, onClose, nested = false, ...body }: PlansSheetProps) {
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      fixedHeightRatio={0.9}
      scrollable
      contentPanning={false}
      stackBehavior={nested ? 'push' : undefined}
    >
      <PlansSheetBody onClose={onClose} {...body} />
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
function PlansSheetBody({ infoOpensOn, ...props }: Omit<PlansSheetProps, 'visible' | 'nested'>) {
  const { flow, waysIn, insiderSheet } = usePlansSheet(props);
  const offering = flow.view === 'offer';

  return (
    <>
      <View className="px-6">
        <PlanSheetHeader {...flow.header} />
      </View>
      <PageFade edges="both" surface="popover">
        <Sheet.ScrollView className="flex-1" contentContainerClassName="gap-6 px-6 py-4">
          {offering ? <PlanOffer {...flow.offer} infoOpensOn={infoOpensOn} /> : <PlanSizes {...flow.sizes} />}
          {offering && waysIn ? <PlanWaysIn {...waysIn} /> : null}
        </Sheet.ScrollView>
      </PageFade>
      <View className="px-6 pt-3">
        <PlanCommit {...flow.commit} />
      </View>
      <InsiderCodeSheet {...insiderSheet} nested />
    </>
  );
}
