import React from 'react';
import { View } from 'react-native';

import { PlanCommit } from '@/features/billing/components/plan-commit';
import { PlanOffer } from '@/features/billing/components/plan-offer';
import { PlanSheetHeader } from '@/features/billing/components/plan-sheet-header';
import { PlanSizes } from '@/features/billing/components/plan-sizes';
import { PlanWaysIn } from '@/features/billing/components/plan-ways-in';
import { usePlanFlow } from '@/features/billing/hooks/use-plan-flow';
import type { PlanSalePicker } from '@/features/billing/hooks/use-plan-sale';
import type { PlanSpend } from '@/features/billing/utils/plan-spend';
import type { PlanId } from 'samwell-shared';

/**
 * The paywall drawn on a page rather than in a sheet: Samwell's cloud panel
 * in Settings, and the Cloud reading voice, for a reader without a plan.
 *
 * The same pieces as `PlansSheet`, with the button, its terms and the legal
 * links straight under what they buy, since the page scrolls as one.
 *
 * A container: the state is `usePlanFlow`'s.
 */
export function PlanPicker({
  line,
  sale,
  infoOpensOn,
  onSample,
  onAccount,
  onInsiderCode,
}: {
  /** The line under the title. The reason it is on screen. */
  line: string;
  sale: PlanSalePicker;
  infoOpensOn?: PlanSpend;
  /** Hear the voices before buying: puts HEAR SAMPLES beside the button. */
  onSample?: (plan: PlanId) => void;
  /** Sign in instead: for somebody whose account already holds a plan. */
  onAccount?: () => void;
  /** Redeem an insider code instead. */
  onInsiderCode?: () => void;
}) {
  const flow = usePlanFlow({ sale, wallLine: line });
  const offering = flow.view === 'offer';
  const sample = onSample ? { onPress: () => onSample(flow.buying), disabled: sale.busy !== null } : null;

  return (
    <View className="gap-4">
      <PlanSheetHeader {...flow.header} />
      {offering ? <PlanOffer {...flow.offer} infoOpensOn={infoOpensOn} /> : <PlanSizes {...flow.sizes} />}
      <PlanCommit {...flow.commit} sample={sample} />
      {offering ? (
        <PlanWaysIn
          onRestore={sale.onRestore}
          restoring={sale.busy === 'restore'}
          disabled={sale.busy !== null}
          onAccount={onAccount}
          onInsiderCode={onInsiderCode}
        />
      ) : null}
    </View>
  );
}
