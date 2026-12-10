import React from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { PlanOfferFailed } from '@/features/billing/components/plan-offer-failed';
import { PlanSizeRow } from '@/features/billing/components/plan-size-row';
import { SIZES_FOOTNOTE, type SizeRow } from '@/features/billing/utils/plan-offer-copy';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import type { PlanId } from 'samwell-shared';

export interface PlanSizesProps {
  rows: SizeRow[];
  /** The store's price for each plan. A missing one draws as waiting. */
  prices: Partial<Record<PlanId, string>>;
  selected: PlanId;
  onSelect: (plan: PlanId) => void;
  failed: boolean;
  onRetry: () => void;
}

/**
 * The sizes, as a list: the same thing, more of it. One line under them says
 * so, since the only difference between the rows is how many Neurons.
 */
export function PlanSizes({ rows, prices, selected, onSelect, failed, onRetry }: PlanSizesProps) {
  const muted = useThemeTokens()['--color-muted-foreground'];

  return (
    <View className="gap-2" accessibilityRole="radiogroup">
      {failed ? <PlanOfferFailed onRetry={onRetry} /> : null}
      {rows.map((row) => (
        <PlanSizeRow
          key={row.plan}
          row={row}
          price={prices[row.plan] ?? null}
          failed={failed}
          selected={!row.held && row.plan === selected}
          onSelect={() => onSelect(row.plan)}
        />
      ))}
      <ThemedText type="bodySm" color={muted} className="pt-2">
        {SIZES_FOOTNOTE}
      </ThemedText>
    </View>
  );
}
