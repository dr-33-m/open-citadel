import React from 'react';
import { View, type TextStyle } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import type { UsageSummary } from '@/features/billing/utils/usage-summary';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import { cn } from '@/lib/cn';
import { asColor } from '@/utils/colors';

const FIGURE: TextStyle = { fontSize: 48, lineHeight: 56, fontVariant: ['tabular-nums'] };
const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

/**
 * What is left: the figure, a bar that starts full and drains, what the rest
 * went on, and when more arrive.
 */
export function UsageCard({ left, total, low, leftShare, spent, resets }: Omit<UsageSummary, 'enough'>) {
  const muted = useThemeTokens()['--color-muted-foreground'];
  const warning = asColor(useCSSVariable('--color-warning-foreground'));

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

      <View className="h-3 bg-muted" accessibilityRole="image" accessibilityLabel={`${left} of ${total} neurons left`}>
        <View
          className={cn('h-full', low ? 'bg-warning-foreground' : 'bg-primary')}
          style={{ width: `${leftShare * 100}%` }}
        />
      </View>

      {spent.length > 0 ? (
        <View className="gap-1">
          <ThemedText type="labelSm" color={muted}>
            USED SO FAR
          </ThemedText>
          {spent.map((line) => (
            <View key={line.key} className="flex-row items-center justify-between gap-3">
              <ThemedText type="bodySm">{line.label}</ThemedText>
              <ThemedText type="bodySm" color={muted} style={TABULAR}>
                {line.amount}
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
