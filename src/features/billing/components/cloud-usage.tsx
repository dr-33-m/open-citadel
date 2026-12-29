import React from 'react';
import { View } from 'react-native';

import { GoldButton } from '@/components/ui/gold-button';
import { DepthChoice, type DepthChoiceProps } from '@/features/billing/components/depth-choice';
import { UsageCard } from '@/features/billing/components/usage-card';
import { UsageEnough } from '@/features/billing/components/usage-enough';
import type { UsagePlan } from '@/features/billing/components/usage-card-header';
import type { UsageSummary } from '@/features/billing/utils/usage-summary';

export interface CloudUsageProps {
  plan: UsagePlan;
  usage: UsageSummary;
  /** How hard he thinks, which is also what the figures below are measured against. */
  depth: DepthChoiceProps;
  onManage: () => void;
  /** To the bigger plans, or null where there is none to be had. */
  onMore: (() => void) | null;
}

/**
 * A subscriber's page: the plan and how much is left of it, and the way to
 * more, which sits at the bottom of the screen, where the thumb is.
 */
export function CloudUsage({ plan, usage, depth, onManage, onMore }: CloudUsageProps) {
  const { enough, ...card } = usage;

  return (
    <View className="grow gap-4">
      <UsageCard {...card} plan={plan} onManage={onManage} />
      <DepthChoice {...depth} />
      {enough ? <UsageEnough {...enough} /> : null}
      {onMore ? (
        <View className="mt-auto pt-4">
          <GoldButton label="GET MORE NEURONS" size="compact" onPress={onMore} />
        </View>
      ) : null}
    </View>
  );
}
