import React from 'react';
import { View } from 'react-native';

import { SlidersHorizontal } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Touchable } from '@/components/ui/touchable';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

export interface UsagePlan {
  /** "Maester". */
  name: string;
  /** "$6 a month", or how a plan that was given is held. Null until known. */
  detail: string | null;
}

/** The plan held, at the head of its card, and the way to change it. */
export function UsageCardHeader({ name, detail, onManage }: UsagePlan & { onManage: () => void }) {
  const tokens = useThemeTokens();

  return (
    <View className="flex-row items-center gap-4 border-b border-border pb-3">
      <View className="flex-1">
        <ThemedText type="headlineSm">{name}</ThemedText>
        {detail ? (
          <ThemedText type="bodySm" color={tokens['--color-muted-foreground']}>
            {detail}
          </ThemedText>
        ) : null}
      </View>
      <Touchable
        className="h-9 w-9 items-center justify-center border border-border"
        onPress={onManage}
        haptic="select"
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Manage your ${name} plan`}
      >
        <SlidersHorizontal size={16} color={tokens['--color-primary']} />
      </Touchable>
    </View>
  );
}
