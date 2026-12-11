import React from 'react';
import { View, type TextStyle } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import type { UsageSegment, UsageSummary } from '@/features/billing/utils/usage-summary';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import { asColor } from '@/utils/colors';

const FIGURE: TextStyle = { fontSize: 48, lineHeight: 56, fontVariant: ['tabular-nums'] };
const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

/**
 * What is left, laid out as a phone shows its storage: the figure, one bar of
 * what has gone, a line for each thing it went on, and when more arrive.
 */
export function UsageCard({ left, total, low, segments, resets }: Omit<UsageSummary, 'enough'>) {
  const tokens = useThemeTokens();
  const muted = tokens['--color-muted-foreground'];
  const warning = asColor(useCSSVariable('--color-warning-foreground'));
  // The bar's colours, strongest first, in the order the lines below are.
  const colors: Record<UsageSegment['key'], string | undefined> = {
    chats: tokens['--color-primary'],
    listening: tokens['--color-foreground'],
    transcripts: muted,
  };

  return (
    <Card className="gap-4 p-4">
      <View>
        <ThemedText type="labelSm" color={muted}>
          NEURONS LEFT
        </ThemedText>
        <View className="flex-row items-baseline gap-2">
          <ThemedText type="headlineLg" style={FIGURE} color={low ? warning : undefined}>
            {left}
          </ThemedText>
          <ThemedText type="bodySm" color={muted} style={TABULAR}>
            {`of ${total}`}
          </ThemedText>
        </View>
      </View>

      <View
        className="h-3 flex-row bg-muted"
        accessibilityRole="image"
        accessibilityLabel={`${left} of ${total} neurons left`}
      >
        {segments.map((segment) => (
          // A hairline of the track between two segments tells them apart.
          <View key={segment.key} className="mr-px" style={{ width: `${segment.share * 100}%`, backgroundColor: colors[segment.key] }} />
        ))}
      </View>

      {segments.length > 0 ? (
        <View className="gap-1">
          {segments.map((segment) => (
            <View key={segment.key} className="flex-row items-center gap-3">
              <View className="h-2.5 w-2.5" style={{ backgroundColor: colors[segment.key] }} />
              <ThemedText type="bodySm" className="flex-1">
                {segment.label}
              </ThemedText>
              <ThemedText type="bodySm" color={muted} style={TABULAR}>
                {segment.amount}
              </ThemedText>
            </View>
          ))}
        </View>
      ) : null}

      {resets ? (
        <View className="border-t border-border pt-3">
          <ThemedText type="bodySm" color={muted}>
            {resets}
          </ThemedText>
        </View>
      ) : null}
    </Card>
  );
}
