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

/** A subscriber's page: the plan, how much is left, and the way to more. */
export function CloudUsage({ plan, usage, onManage, onMore }: CloudUsageProps) {
  const { enough, ...card } = usage;

  return (
    <View className="gap-4">
      <UsagePlanRow {...plan} onManage={onManage} />
      <UsageCard {...card} />
      {enough ? <UsageEnough {...enough} /> : null}
      {onMore ? <GoldButton label="GET MORE NEURONS" size="compact" onPress={onMore} /> : null}
    </View>
  );
}
