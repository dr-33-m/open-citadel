import React from 'react';
import { View, type TextStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

/** The one headline on the screen, a step up from a page title. */
const HEADLINE: TextStyle = { fontSize: 36, lineHeight: 42, letterSpacing: -0.5 };

/** The paywall's headline and the one line under it. It sits above the scroll, never in it. */
export function PlanOfferHeader({ title, line }: { title: string; line: string | null }) {
  const muted = useThemeTokens()['--color-muted-foreground'];

  return (
    <View className="gap-2">
      <ThemedText type="headlineLg" style={HEADLINE} className="text-center" accessibilityRole="header">
        {title}
      </ThemedText>
      {line ? (
        <ThemedText type="bodyMd" color={muted} className="px-4 text-center">
          {line}
        </ThemedText>
      ) : null}
    </View>
  );
}
