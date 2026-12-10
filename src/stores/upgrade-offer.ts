import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { TrendingUp } from '@/components/icons';
import type { ToastOptions } from '@/components/toast/types';
import { CAN_SELL_PLANS } from '@/features/billing/utils/can-sell';
import { offerPeriod, shouldOffer } from '@/features/billing/utils/upgrade-offer';
import { useSubscriptionStore } from '@/stores/subscription';

/** Which period the offer has been made in, kept across launches. */
const KEY = 'billing.upgrade-offered-for';

type UpgradeOfferState = {
  /** The plans sheet raised by the offer, or by MORE NEURONS under the meter. */
  visible: boolean;
  offeredFor: string | null;
  open: () => void;
  close: () => void;
  markOffered: (period: string) => void;
};

/**
 * The way to more Neurons from anywhere, including from outside React (a
 * chat turn is refused in a service). `UpgradeOfferHost`, at the root, draws
 * the sheet this opens.
 */
export const useUpgradeOffer = create<UpgradeOfferState>((set) => ({
  visible: false,
  offeredFor: null,
  open: () => set({ visible: true }),
  close: () => set({ visible: false }),
  markOffered: (period) => {
    set({ offeredFor: period });
    void AsyncStorage.setItem(KEY, period).catch(() => undefined);
  },
}));

void AsyncStorage.getItem(KEY)
  .then((offeredFor) => {
    if (offeredFor && !useUpgradeOffer.getState().offeredFor) useUpgradeOffer.setState({ offeredFor });
  })
  // Not knowing means at worst offering once more.
  .catch(() => undefined);

/**
 * What the out-of-Neurons toast becomes when there is more to offer and it
 * has not been offered this period, or null to say it plainly. Asking counts
 * as offering.
 */
export function moreNeuronsOffer(): ToastOptions | null {
  const { status, plan, balance } = useSubscriptionStore.getState();
  const period = offerPeriod(status === 'active' ? plan : null, balance.periodEndsAt);
  const { offeredFor, markOffered, open } = useUpgradeOffer.getState();
  if (!CAN_SELL_PLANS || !shouldOffer(period, offeredFor)) return null;
  markOffered(period);
  return {
    message: 'You are out of Neurons for this month. See plans with more.',
    actionIcon: TrendingUp,
    actionLabel: 'More neurons',
    onActionPress: open,
    dismissLabel: 'Not now',
    persistent: true,
  };
}
