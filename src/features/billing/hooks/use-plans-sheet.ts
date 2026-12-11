import React from 'react';

import { showToast } from '@/components/toast/toast-provider';
import { useInsiderCode } from '@/features/billing/hooks/use-insider-code';
import { usePlanFlow } from '@/features/billing/hooks/use-plan-flow';
import { usePlanSale } from '@/features/billing/hooks/use-plan-sale';
import type { Pitch } from '@/features/billing/utils/plan-pitch';
import type { PlanView } from '@/features/billing/utils/plan-reader';
import { useBackHandler } from '@/hooks/use-back-handler';
import { useCloudIdentity } from '@/hooks/use-cloud-identity';
import { useAccountStore } from '@/stores/account';
import { useSubscriptionStore } from '@/stores/subscription';

async function signIn(): Promise<void> {
  await useAccountStore.getState().signIn('sign_in');
  const error = useAccountStore.getState().error;
  if (error) showToast({ message: error, key: 'billing' });
}

/**
 * The plans sheet: the paywall's flow, the ways into a plan that are not
 * buying one, and closing itself once a plan has arrived.
 */
export function usePlansSheet({
  onClose,
  line,
  pitch,
  onActivated,
  initialView,
}: {
  onClose: () => void;
  line?: string;
  pitch?: Pitch;
  onActivated?: () => void;
  initialView?: PlanView;
}) {
  const identity = useCloudIdentity();
  const status = useSubscriptionStore((s) => s.status);
  const refresh = useSubscriptionStore((s) => s.refresh);

  // Once only. A plan can arrive two ways: the purchase reports it, or a
  // payment that confirmed a moment late lands in the store afterwards with
  // the sheet still open. Either closes the sheet; both must not.
  const finished = React.useRef(false);
  const activated = React.useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onClose();
    onActivated?.();
  }, [onActivated, onClose]);

  // The late arrival. Only a change to active while the sheet is open counts:
  // a reader who opened it already holding a plan is here to change plans.
  const [openedActive] = React.useState(status === 'active');
  // A code being redeemed has a last screen of its own, over this sheet.
  const redeeming = React.useRef(false);
  React.useEffect(() => {
    if (status === 'active' && !openedActive && !redeeming.current) activated();
  }, [status, openedActive, activated]);

  // A plan holder is shown what is left, so ask again as the sheet opens.
  React.useEffect(() => {
    if (openedActive) void refresh();
  }, [openedActive, refresh]);

  const { picker } = usePlanSale({ enabled: identity.kind !== 'unknown', onActivated: activated });
  const flow = usePlanFlow({ sale: picker, pitch, wallLine: line, initialView, onDismiss: onClose });
  useBackHandler(flow.canGoBack, flow.back);

  const code = useInsiderCode();
  const openCode = () => {
    redeeming.current = true;
    code.open();
  };
  const closeCode = () => {
    code.sheet.onClose();
    redeeming.current = false;
    if (!openedActive && useSubscriptionStore.getState().status === 'active') activated();
  };

  return {
    flow,
    /** Null for somebody who has a plan: these are the ways to one. */
    waysIn: openedActive
      ? null
      : {
          onRestore: picker.onRestore,
          restoring: picker.busy === 'restore',
          disabled: picker.busy !== null,
          onAccount: identity.kind === 'account' ? undefined : () => void signIn(),
          onInsiderCode: openCode,
        },
    insiderSheet: { ...code.sheet, onClose: closeCode },
  };
}
