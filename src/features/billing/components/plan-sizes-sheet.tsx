import React from 'react';
import { View } from 'react-native';

import { FitSheet } from '@/components/fit-sheet';
import { PlanCommit } from '@/features/billing/components/plan-commit';
import { PlanSheetHeader } from '@/features/billing/components/plan-sheet-header';
import { PlanSizes } from '@/features/billing/components/plan-sizes';
import { usePlanSizesSheet } from '@/features/billing/hooks/use-plans-sheet';

export interface PlanSizesSheetProps {
  visible: boolean;
  onClose: () => void;
  /** A plan is active: the sheet has closed itself, and what is behind it can go. */
  onActivated?: () => void;
  /** Rising over another sheet, which stays beneath it. */
  nested?: boolean;
}

/** Around the sizes, inside the pinned header and footer. */
const SIZES = { paddingHorizontal: 24, paddingVertical: 16 } as const;

/**
 * The three sizes, in a sheet as tall as they are: "Get more neurons", the
 * rows, and under them the button, what it charges and the legal links.
 *
 * Where the paywall's ALL PLANS goes, and where somebody on a plan goes for
 * more. One sheet for both, so the sizes cannot be drawn two ways.
 */
export function PlanSizesSheet({ visible, onClose, onActivated, nested = false }: PlanSizesSheetProps) {
  // Built the first time it is asked for, then fresh at every opening: the
  // choice made last time, and a purchase already reported, are not carried.
  const [asks, setAsks] = React.useState({ count: visible ? 1 : 0, wasVisible: visible });
  if (visible !== asks.wasVisible) setAsks({ count: visible ? asks.count + 1 : asks.count, wasVisible: visible });
  if (asks.count === 0) return null;
  return <SizesSheetBody key={asks.count} visible={visible} onClose={onClose} onActivated={onActivated} nested={nested} />;
}

function SizesSheetBody({ visible, onClose, onActivated, nested }: Required<Omit<PlanSizesSheetProps, 'onActivated'>> & Pick<PlanSizesSheetProps, 'onActivated'>) {
  const flow = usePlanSizesSheet({ onClose, onActivated });

  return (
    <FitSheet
      visible={visible}
      onClose={onClose}
      header={
        <View className="px-6">
          <PlanSheetHeader {...flow.header} />
        </View>
      }
      contentStyle={SIZES}
      footer={
        <View className="px-6 pt-2">
          <PlanCommit {...flow.commit} />
        </View>
      }
      stackBehavior={nested ? 'push' : undefined}
    >
      <PlanSizes {...flow.sizes} />
    </FitSheet>
  );
}
