import React from 'react';

import { PlansSheet } from '@/features/billing/components/plans-sheet';
import { useUpgradeOffer } from '@/stores/upgrade-offer';

/**
 * The plans sheet that can be asked for from anywhere: the out-of-Neurons
 * toast, and MORE NEURONS under the credit meter.
 *
 * A container, nothing drawn of its own. It sits at the root because the
 * toast that opens it can be raised over any screen.
 */
export function UpgradeOfferHost() {
  const visible = useUpgradeOffer((s) => s.visible);
  const close = useUpgradeOffer((s) => s.close);
  return <PlansSheet visible={visible} onClose={close} line="More Neurons, more of Samwell each month." nested />;
}
