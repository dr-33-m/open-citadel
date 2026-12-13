import React from 'react';
import type { PurchasesPackage } from 'react-native-purchases';

import { FitSheet } from '@/components/fit-sheet';
import { PlanChangeSheet } from '@/features/billing/components/plan-change-sheet';
import { PlanManageHeader } from '@/features/billing/components/plan-manage-header';
import { PlanManageView } from '@/features/billing/components/plan-manage-view';
import type { PlanChangeDirection } from '@/features/billing/hooks/use-plan-change';
import { biggerPlan } from '@/features/billing/utils/plan-reader';
import { planStanding } from '@/features/billing/utils/plan-standing';
import type { SubscriptionLifecycle } from '@/services/purchase-lifecycle';
import type { PurchaseOutcome } from '@/stores/subscription';
import { planRank, type CreditBalance, type PlanId } from 'samwell-shared';

/** Around the plan and its rows, under the pinned title. */
const BODY = { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 8, gap: 20 } as const;

type SubscriptionBusy = PlanId | 'restore' | 'manage' | null;

export function SubscriptionManagementSheet({
  visible,
  plan,
  lifecycle,
  balance,
  packages,
  failed,
  onRetry,
  testStore,
  busy,
  onClose,
  onChoose,
  onRestore,
  onManage,
  onInsiderCode,
}: {
  visible: boolean;
  plan: PlanId;
  lifecycle: SubscriptionLifecycle | null;
  /** What is left, whether the plan was bought or given, and when it ends. */
  balance: CreditBalance;
  packages: Partial<Record<PlanId, PurchasesPackage>>;
  /** The store would not give its prices. */
  failed: boolean;
  onRetry: () => void;
  testStore: boolean;
  busy: SubscriptionBusy;
  onClose: () => void;
  onChoose: (plan: PlanId, packageToBuy: PurchasesPackage) => Promise<PurchaseOutcome>;
  onRestore: () => void;
  onManage: () => void;
  /** Redeem another insider code. Only offered on an insider plan. */
  onInsiderCode: () => void;
}) {
  // The direction outlives the sheet's closing, so its content does not change as it slides away.
  const [change, setChange] = React.useState<{ open: boolean; direction: PlanChangeDirection }>({
    open: false,
    direction: 'upgrade',
  });
  // Bought or given, and everything the sheet says about which: see
  // `planStanding`.
  const standing = planStanding({ plan, lifecycle, balance, testStore });
  const openChange = React.useCallback(
    (direction: PlanChangeDirection) => setChange({ open: true, direction }),
    [],
  );
  const closeChange = React.useCallback(() => setChange((current) => ({ ...current, open: false })), []);
  // A change that went through closes both sheets.
  const done = React.useCallback(() => {
    closeChange();
    onClose();
  }, [closeChange, onClose]);

  return (
    <>
      <FitSheet
        visible={visible}
        onClose={onClose}
        heightRatio={0.88}
        header={<PlanManageHeader standing={standing} />}
        contentStyle={BODY}
      >
        <PlanManageView
          plan={plan}
          standing={standing}
          canUpgrade={biggerPlan(plan) !== null}
          canDowngrade={planRank(plan) > 0}
          busy={busy}
          testStore={testStore}
          onUpgrade={() => openChange('upgrade')}
          onDowngrade={() => openChange('downgrade')}
          onRestore={onRestore}
          onManage={onManage}
          onInsiderCode={onInsiderCode}
        />
      </FitSheet>
      <PlanChangeSheet
        visible={change.open}
        onClose={closeChange}
        direction={change.direction}
        plan={plan}
        balance={balance}
        lifecycle={lifecycle}
        packages={packages}
        failed={failed}
        onRetry={onRetry}
        busy={busy !== null}
        onChoose={onChoose}
        backLabel={standing.title.toUpperCase()}
        onBack={closeChange}
        onDone={done}
      />
    </>
  );
}
