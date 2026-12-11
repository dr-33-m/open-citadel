import React from 'react';
import { View } from 'react-native';

import { GoldButton } from '@/components/ui/gold-button';
import { UsageCard } from '@/features/billing/components/usage-card';
import { UsageEnough } from '@/features/billing/components/usage-enough';
import { UsagePlanRow, type UsagePlanRowProps } from '@/features/billing/components/usage-plan-row';
import type { UsageSummary } from '@/features/billing/utils/usage-summary';

export interface CloudUsageProps {
  plan: Omit<UsagePlanRowProps, 'onManage'>;
  usage: UsageSummary;
  onManage: () => void;
  /** To the bigger plans, or null where there is none to be had. */
  onMore: (() => void) | null;
}

/**
 * A subscriber's page: the plan, how much is left, and the way to more, which
 * sits at the bottom of the screen, where the thumb is.
 */
export function CloudUsage({ plan, usage, onManage, onMore }: CloudUsageProps) {
  const { enough, ...card } = usage;

  return (
    <View className="grow gap-4">
      <UsagePlanRow {...plan} onManage={onManage} />
      <UsageCard {...card} />
      {enough ? <UsageEnough {...enough} /> : null}
      {onMore ? (
        <View className="mt-auto pt-4">
          <GoldButton label="GET MORE NEURONS" size="compact" onPress={onMore} />
        </View>
      ) : null}
    </View>
  );
}
