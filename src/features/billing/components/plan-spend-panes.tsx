import React from 'react';

import { SwitchPanes } from '@/components/switch-panes';
import { useSheetSettled } from '@/components/ui/sheet';
import { PlanSpendPane } from '@/features/billing/components/plan-spend-pane';
import type { PlanSpend, PlanSpendSide } from '@/features/billing/utils/plan-spend';

/** The sides, left to right as their tiles sit. */
const ORDER: readonly PlanSpend[] = ['messages', 'voices'];

export interface PlanSpendPanesProps {
  shown: PlanSpend;
  /** Each side, or null for one the server did not send. */
  sides: Record<PlanSpend, PlanSpendSide | null>;
}

/**
 * The messages and the voices of a plan, under their tiles, trading places
 * the way Lite and Enhanced do under their switch: a cross-fade with a short
 * step toward the tile just chosen, and no travel under Reduce Motion.
 *
 * The side not showing is built once the sheet has landed, not mid-rise and
 * not on the press that asks for it, so choosing it only reveals it.
 */
export function PlanSpendPanes({ shown, sides }: PlanSpendPanesProps) {
  const settled = useSheetSettled();

  return (
    <SwitchPanes
      order={ORDER}
      value={shown}
      warm={settled}
      panes={{
        messages: sides.messages ? <PlanSpendPane side={sides.messages} /> : null,
        voices: sides.voices ? <PlanSpendPane side={sides.voices} /> : null,
      }}
    />
  );
}
