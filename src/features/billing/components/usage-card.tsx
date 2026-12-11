import React from 'react';
import { View, type TextStyle } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { UsageCardHeader, type UsagePlan } from '@/features/billing/components/usage-card-header';
import type { UsageSummary } from '@/features/billing/utils/usage-summary';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import { cn } from '@/lib/cn';
import { asColor } from '@/utils/colors';

const FIGURE: TextStyle = { fontSize: 48, lineHeight: 56, fontVariant: ['tabular-nums'] };
const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

export type UsageCardProps = Omit<UsageSummary, 'enough'> & { plan: UsagePlan; onManage: () => void };

/**
 * The plan and what is left of it, in one card: its name, the figure, a bar
 * that starts full and drains, what the rest went on, and when more arrive.
 */
export function UsageCard({ plan, onManage, left, total, low, leftShare, spent, resets }: UsageCardProps) {
  const muted = useThemeTokens()['--color-muted-foreground'];
  const warning = asColor(useCSSVariable('--color-warning-foreground'));

  return (
    <Card className="gap-4 p-4">
      <UsageCardHeader {...plan} onManage={onManage} />

      <View className="flex-row items-baseline gap-2">
        <ThemedText type="headlineLg" style={FIGURE} color={low ? warning : undefined}>
          {left}
        </ThemedText>
        <ThemedText type="bodySm" color={muted} style={TABULAR}>
          {`of ${total} neurons left`}
        </ThemedText>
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
