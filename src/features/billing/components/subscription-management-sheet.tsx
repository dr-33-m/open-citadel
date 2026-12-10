import React from 'react';
import type { PurchasesPackage } from 'react-native-purchases';

import { Sheet } from '@/components/ui/sheet';
import { PlanChangeView } from '@/features/billing/components/plan-change-view';
import { PlanManageView } from '@/features/billing/components/plan-manage-view';
import type { PlanChangeDirection } from '@/features/billing/hooks/use-plan-change';
import { biggerPlan } from '@/features/billing/utils/plan-reader';
import { planStanding } from '@/features/billing/utils/plan-standing';
import { useBackHandler } from '@/hooks/use-back-handler';
import type { SubscriptionLifecycle } from '@/services/purchase-lifecycle';
import type { PurchaseOutcome } from '@/stores/subscription';
import { planRank, type CreditBalance, type PlanId } from 'samwell-shared';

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
  const [view, setView] = React.useState<'manage' | PlanChangeDirection>('manage');
  // Bought or given, and everything the sheet says about which: see
  // `planStanding`.
  const standing = planStanding({ plan, lifecycle, balance, testStore });
  const changing = view !== 'manage';
  const toManage = React.useCallback(() => setView('manage'), []);
  const close = React.useCallback(() => {
    setView('manage');
    onClose();
  }, [onClose]);

  useBackHandler(changing, toManage);

  return (
    <Sheet visible={visible} onClose={close} fixedHeightRatio={0.88} scrollable contentPanning={false}>
      {view === 'manage' ? (
        <PlanManageView
          plan={plan}
          standing={standing}
          canUpgrade={biggerPlan(plan) !== null}
          canDowngrade={planRank(plan) > 0}
          busy={busy}
          testStore={testStore}
          onUpgrade={() => setView('upgrade')}
          onDowngrade={() => setView('downgrade')}
          onRestore={onRestore}
          onManage={onManage}
          onInsiderCode={onInsiderCode}
        />
      ) : (
        <PlanChangeView
          direction={view}
          plan={plan}
          balance={balance}
          lifecycle={lifecycle}
          packages={packages}
          failed={failed}
          onRetry={onRetry}
          busy={busy !== null}
          onChoose={onChoose}
          backLabel={standing.title.toUpperCase()}
          onBack={toManage}
          onDone={close}
        />
      )}
    </Sheet>
  );
}
