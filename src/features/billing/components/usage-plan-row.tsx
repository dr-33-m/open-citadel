import React from 'react';
import { View } from 'react-native';

import type { LucideIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { PrefixIcon } from '@/components/ui/prefix-icon';
import { Touchable } from '@/components/ui/touchable';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

export interface UsagePlanRowProps {
  icon: LucideIcon;
  /** "Maester". */
  name: string;
  /** "$6 a month", or how a plan that was given is held. Null until known. */
  detail: string | null;
  onManage: () => void;
}

/** The plan held, and the way to change it. */
export function UsagePlanRow({ icon, name, detail, onManage }: UsagePlanRowProps) {
  const tokens = useThemeTokens();

  return (
    <Touchable onPress={onManage} haptic="select" accessibilityRole="button" accessibilityLabel={`${name} plan. Manage`}>
      <Card className="flex-row items-center gap-4 p-3">
        <PrefixIcon icon={icon} size={40} color={tokens['--color-primary']} />
        <View className="flex-1">
          <ThemedText type="headlineSm">{name}</ThemedText>
          {detail ? (
            <ThemedText type="bodySm" color={tokens['--color-muted-foreground']}>
              {detail}
            </ThemedText>
          ) : null}
        </View>
        <ThemedText type="labelSm" color={tokens['--color-primary']}>
          MANAGE
        </ThemedText>
      </Card>
    </Touchable>
  );
}
