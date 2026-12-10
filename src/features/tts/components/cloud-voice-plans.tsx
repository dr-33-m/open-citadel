import React from 'react';
import type { PlanId } from 'samwell-shared';

import { PlanPicker } from '@/features/billing/components/plan-picker';
import { usePlanSale } from '@/features/billing/hooks/use-plan-sale';
import { CLOUD_PLANS_LINE } from '@/features/tts/utils/voice-copy';
import { useCloudIdentity } from '@/hooks/use-cloud-identity';

export interface CloudVoicePlansProps {
  /** Hear a plan's voices before buying it. */
  onSample: (plan: PlanId) => void;
}

/**
 * The paywall, where the cloud voices would be: what a reader without a plan
 * finds under the Cloud card, as under Samwell's own.
 *
 * A container, nothing drawn of its own: the selling is `usePlanSale` and the
 * drawing is `PlanPicker`. Beside its button it offers HEAR SAMPLES, which
 * this is the one place to offer: the plans are here for their voices, and
 * the voices can be heard for nothing. A plan bought here needs no telling
 * anybody: the subscription store turns active and `useVoiceSource` swaps
 * this for the voices.
 */
export function CloudVoicePlans({ onSample }: CloudVoicePlansProps) {
  const identity = useCloudIdentity();
  const { picker } = usePlanSale({ enabled: identity.kind !== 'unknown' });

  return <PlanPicker line={CLOUD_PLANS_LINE} sale={picker} infoOpensOn="voices" onSample={onSample} />;
}
