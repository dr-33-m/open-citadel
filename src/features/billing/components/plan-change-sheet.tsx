import React from 'react';
import { View } from 'react-native';

import { FitSheet } from '@/components/fit-sheet';
import { PlanCommit } from '@/features/billing/components/plan-commit';
import { PlanSheetHeader } from '@/features/billing/components/plan-sheet-header';
import { PlanSizes } from '@/features/billing/components/plan-sizes';
import { useOpenings } from '@/features/billing/hooks/use-openings';
import { usePlanChange, type PlanChangeInput } from '@/features/billing/hooks/use-plan-change';

export interface PlanChangeSheetProps extends PlanChangeInput {
  visible: boolean;
  onClose: () => void;
}

/** Around the sizes, inside the pinned header and footer. */
const SIZES = { paddingHorizontal: 24, paddingVertical: 16 } as const;

/**
 * The sizes to move to, up or down, in a sheet as tall as they are: the way
 * back and the title over them, the commit under them.
 *
 * It rises over the manage sheet rather than replacing its content, so each
 * is as tall as what it holds. Built the first time it is asked for, and fresh
 * at every opening, so a choice made last time is not carried.
 */
export function PlanChangeSheet({ visible, onClose, ...input }: PlanChangeSheetProps) {
  const openings = useOpenings(visible);
  if (openings === 0) return null;
  return <ChangeSheetBody key={openings} visible={visible} onClose={onClose} {...input} />;
}

function ChangeSheetBody({ visible, onClose, ...input }: PlanChangeSheetProps) {
  const change = usePlanChange(input);

  return (
    <FitSheet
      visible={visible}
      onClose={onClose}
      stackBehavior="push"
      header={
        <View className="px-6">
          <PlanSheetHeader {...change.header} />
        </View>
      }
      contentStyle={SIZES}
      footer={
        <View className="px-6 pt-3">
          <PlanCommit {...change.commit} />
        </View>
      }
    >
      <PlanSizes {...change.sizes} />
    </FitSheet>
  );
}
