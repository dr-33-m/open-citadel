import React from 'react';
import { View, type TextStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import type { PlanSpendSide } from '@/features/billing/utils/plan-spend';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

/**
 * One side of a plan's Neurons, under its tile: why the figure moves, then
 * the figure case by case (by kind of question, or by voice).
 *
 * The same pane draws the messages and the voices (`plan-spend.ts` gives both
 * one shape), so the two read as two answers to one question.
 */
export function PlanSpendPane({ side }: { side: PlanSpendSide }) {
  const muted = useThemeTokens()['--color-muted-foreground'];

  return (
    <View className="gap-4">
      <ThemedText type="bodySm" color={muted}>
        {side.line}
      </ThemedText>
      <View>
        {side.rows.map((row) => (
          <View key={row.key} className="flex-row items-baseline justify-between gap-3 border-b border-surface-tertiary py-3">
            <ThemedText type="bodyMd" className="flex-1" numberOfLines={1}>
              {row.name}
            </ThemedText>
            <ThemedText type="bodySm" color={muted} style={TABULAR}>
              {row.value}
            </ThemedText>
          </View>
        ))}
      </View>
      <ThemedText type="bodySm" color={muted}>
        {side.note}
      </ThemedText>
    </View>
  );
}
