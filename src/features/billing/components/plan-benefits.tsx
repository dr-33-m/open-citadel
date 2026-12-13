import React from 'react';
import { View } from 'react-native';

import { Globe, Headphones, Search, Target, type LucideIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { BENEFITS, type BenefitKey } from '@/features/billing/utils/plan-pitch';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

const ICONS: Record<BenefitKey, LucideIcon> = {
  patterns: Search,
  check: Globe,
  follow: Target,
  listen: Headphones,
};

/** What Samwell does for you, four times: what you get, then how he does it. */
export function PlanBenefits() {
  const tokens = useThemeTokens();
  const gold = tokens['--color-primary'];
  const muted = tokens['--color-muted-foreground'];

  return (
    <View className="gap-6 self-center">
      {BENEFITS.map(({ key, title, how }) => {
        const Icon = ICONS[key];
        return (
          <View key={key} className="flex-row items-center gap-4">
            <View className="h-10 w-10 items-center justify-center border border-border bg-card">
              <Icon size={20} color={gold} />
            </View>
            <View className="shrink">
              <ThemedText type="headlineSm">{title}</ThemedText>
              <ThemedText type="bodySm" color={muted}>
                {how}
              </ThemedText>
            </View>
          </View>
        );
      })}
    </View>
  );
}
