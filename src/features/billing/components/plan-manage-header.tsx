import React from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import type { PlanStanding } from '@/features/billing/utils/plan-standing';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

/** The manage sheet's title and the line under it. Pinned above what scrolls, never in it. */
export function PlanManageHeader({ standing }: { standing: PlanStanding }) {
  const muted = useThemeTokens()['--color-muted-foreground'];

  return (
    <View className="gap-1 px-6">
      <ThemedText type="headlineSm">{standing.title}</ThemedText>
      <ThemedText type="bodySm" color={muted}>
        {standing.subtitle}
      </ThemedText>
    </View>
  );
}
