import React from 'react';
import { View } from 'react-native';

import { PlanOfferFailed } from '@/features/billing/components/plan-offer-failed';
import { PlanSizeRow } from '@/features/billing/components/plan-size-row';
import type { SizeRow } from '@/features/billing/utils/plan-offer-copy';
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

/** The sizes, as a list: the only difference between the rows is how many neurons. */
export function PlanSizes({ rows, prices, selected, onSelect, failed, onRetry }: PlanSizesProps) {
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
    </View>
  );
}
