import React from 'react';
import { View } from 'react-native';

import { ChevronLeft } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Touchable } from '@/components/ui/touchable';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

export interface PlanSheetHeaderProps {
  title: string;
  line: string;
  /** Where the back row leads, in capitals. Null for a view with nothing behind it. */
  back: string | null;
  onBack: () => void;
}

/**
 * The paywall's header: the way back where there is one, the title and one
 * line. It sits above the scroll, never in it.
 */
export function PlanSheetHeader({ title, line, back, onBack }: PlanSheetHeaderProps) {
  const tokens = useThemeTokens();
  const gold = tokens['--color-primary'];

  return (
    <View className="gap-1">
      {back ? (
        <Touchable
          className="h-11 flex-row items-center gap-1 self-start"
          onPress={onBack}
          haptic="select"
          hitSlop={{ top: 4, bottom: 8, right: 16 }}
          accessibilityRole="button"
          accessibilityLabel={`Back to ${back.toLowerCase()}`}
        >
          <ChevronLeft size={18} color={gold} strokeWidth={2} />
          <ThemedText type="labelSm" color={gold}>
            {back}
          </ThemedText>
        </Touchable>
      ) : null}
      <ThemedText type="headlineSm">{title}</ThemedText>
      <ThemedText type="bodySm" color={tokens['--color-muted-foreground']}>
        {line}
      </ThemedText>
    </View>
  );
}
