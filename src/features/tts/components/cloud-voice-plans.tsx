import React from 'react';

import { PlanPicker } from '@/features/billing/components/plan-picker';
import { usePlanSale } from '@/features/billing/hooks/use-plan-sale';
import { useCloudIdentity } from '@/hooks/use-cloud-identity';

/**
 * The paywall, where the cloud voices would be: what a reader without a plan
 * finds under Cloud, as under Samwell's own, with the voices leading.
 *
 * A container, nothing drawn of its own: the selling is `usePlanSale` and the
 * drawing is `PlanPicker`. A plan bought here needs no telling anybody: the
 * subscription store turns active and `useVoiceSource` swaps this for the
 * voices.
 */
export function CloudVoicePlans() {
  const identity = useCloudIdentity();
  const { picker } = usePlanSale({ enabled: identity.kind !== 'unknown' });

  return <PlanPicker pitch="voices" sale={picker} />;
}
