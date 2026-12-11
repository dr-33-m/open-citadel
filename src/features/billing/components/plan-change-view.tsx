import React from 'react';
import { View } from 'react-native';

import { PageFade } from '@/components/scroll-fades';
import { Sheet } from '@/components/ui/sheet';
import { PlanCommit } from '@/features/billing/components/plan-commit';
import { PlanSheetHeader } from '@/features/billing/components/plan-sheet-header';
import { PlanSizes } from '@/features/billing/components/plan-sizes';
import { usePlanChange, type PlanChangeInput } from '@/features/billing/hooks/use-plan-change';

/**
 * The manage sheet's second face: the sizes to move to, under a pinned header
 * and over a pinned commit. A container, so the choice made in it starts
 * fresh each time it is opened.
 */
export function PlanChangeView(input: PlanChangeInput) {
  const change = usePlanChange(input);

  return (
    <>
      <View className="px-6">
        <PlanSheetHeader {...change.header} />
      </View>
      <PageFade edges="both" surface="popover">
        <Sheet.ScrollView className="flex-1" contentContainerClassName="px-6 py-4">
          <PlanSizes {...change.sizes} />
        </Sheet.ScrollView>
      </PageFade>
      <View className="px-6 pt-3">
        <PlanCommit {...change.commit} />
      </View>
    </>
  );
}
