import React from 'react';
import { View, type TextStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { PrefixIcon } from '@/components/ui/prefix-icon';
import { Shimmer } from '@/components/ui/shimmer';
import { Touchable } from '@/components/ui/touchable';
import { PLAN_ICON } from '@/features/billing/utils/plan-icon';
import type { SizeRow } from '@/features/billing/utils/plan-offer-copy';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import { cn } from '@/lib/cn';

const TABULAR: TextStyle = { fontVariant: ['tabular-nums'] };

export interface PlanSizeRowProps {
  row: SizeRow;
  /** The store's price, or null while it is not in hand. */
  price: string | null;
  /** The store would not give its prices, so none is coming. */
  failed: boolean;
  selected: boolean;
  onSelect: () => void;
}

/**
 * One size of plan: its name and what sets it apart on the left, its Neurons
 * and price on the right. The chosen one is outlined in gold. A plan already
 * held says so and takes no press.
 */
export function PlanSizeRow({ row, price, failed, selected, onSelect }: PlanSizeRowProps) {
  const tokens = useThemeTokens();
  const muted = tokens['--color-muted-foreground'];

  return (
    <Touchable
      onPress={row.held ? undefined : onSelect}
      disabled={row.held}
      haptic="select"
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled: row.held }}
      accessibilityLabel={`${row.name}, ${row.neurons} neurons a month${price ? `, ${price}` : ''}. ${row.detail}`}
    >
      {/* One height for every row, so choosing one moves nothing. */}
      <Card className={cn('min-h-20 flex-row items-center gap-3 p-3', selected && 'border-primary')}>
        <PrefixIcon icon={PLAN_ICON[row.plan]} size={36} color={selected ? tokens['--color-primary'] : muted} />
        <View className="flex-1 gap-0.5">
          <ThemedText type="bodyMd" numberOfLines={1}>
            {row.name}
          </ThemedText>
          <ThemedText type="bodySm" color={muted} numberOfLines={2}>
            {row.detail}
          </ThemedText>
        </View>
        <View className="items-end gap-0.5">
          <ThemedText type="headlineSm" style={TABULAR}>
            {row.neurons}
          </ThemedText>
          {price ? (
            <ThemedText type="bodySm" color={muted} style={TABULAR}>
              {price} a month
            </ThemedText>
          ) : failed ? null : (
            <Shimmer as="view">
              <View className="h-4 w-16 bg-muted" />
            </Shimmer>
          )}
        </View>
      </Card>
    </Touchable>
  );
}
