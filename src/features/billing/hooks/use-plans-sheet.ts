import React from 'react';

import { showToast } from '@/components/toast/toast-provider';
import { useInsiderCode } from '@/features/billing/hooks/use-insider-code';
import { usePlanFlow } from '@/features/billing/hooks/use-plan-flow';
import { usePlanSale } from '@/features/billing/hooks/use-plan-sale';
import type { Pitch } from '@/features/billing/utils/plan-pitch';
import { useCloudIdentity } from '@/hooks/use-cloud-identity';
import { useAccountStore } from '@/stores/account';
import { useSubscriptionStore } from '@/stores/subscription';

async function signIn(): Promise<void> {
  await useAccountStore.getState().signIn('sign_in');
  const error = useAccountStore.getState().error;
  if (error) showToast({ message: error, key: 'billing' });
}

/**
 * What every plans sheet needs: the sale, and closing itself once a plan has
 * arrived, by whichever way it does.
 */
export function usePlanSheetSale({
  onClose,
  onActivated,
  open,
}: {
  onClose: () => void;
  onActivated?: () => void;
  /** The sheet is on screen: a plan arriving while it is closed is none of its business. */
  open: boolean;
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
  const redeemingRef = React.useRef(false);
  React.useEffect(() => {
    if (open && status === 'active' && !openedActive && !redeemingRef.current) activated();
  }, [open, status, openedActive, activated]);

  // A plan holder is shown what is left, so ask again as the sheet opens.
  React.useEffect(() => {
    if (openedActive) void refresh();
  }, [openedActive, refresh]);

  const { picker } = usePlanSale({ enabled: identity.kind !== 'unknown', onActivated: activated });
  return { picker, identity, openedActive, redeemingRef, activated };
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
  onShowSizes,
  open,
}: {
  onClose: () => void;
  open: boolean;
  line?: string;
  pitch?: Pitch;
  onActivated?: () => void;
  onShowSizes?: () => void;
}) {
  const { picker, identity, openedActive, redeemingRef, activated } = usePlanSheetSale({ onClose, onActivated, open });
  const flow = usePlanFlow({ sale: picker, pitch, wallLine: line, onShowSizes, onDismiss: onClose });

  const code = useInsiderCode();
  const openCode = () => {
    redeemingRef.current = true;
    code.open();
  };
  const closeCode = () => {
    code.sheet.onClose();
    redeemingRef.current = false;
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

/** The sizes sheet: the same sale, and the flow opened on the three sizes. */
export function usePlanSizesSheet({
  onClose,
  onActivated,
  open,
}: {
  onClose: () => void;
  onActivated?: () => void;
  open: boolean;
}) {
  const { picker } = usePlanSheetSale({ onClose, onActivated, open });
  return usePlanFlow({ sale: picker, initialView: 'sizes', onDismiss: onClose });
}
