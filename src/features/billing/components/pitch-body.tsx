import React from 'react';
import { View } from 'react-native';
import type { VoiceModelView } from 'samwell-shared';

import { TrustLine } from '@/components/stage/trust-line';
import { PitchVoices } from '@/features/billing/components/pitch-voices';
import { PlanBenefits } from '@/features/billing/components/plan-benefits';
import { TRUST_LINE, type Pitch } from '@/features/billing/utils/plan-pitch';

export interface PitchBodyProps {
  pitch: Pitch;
  /** The cloud voices the server offers. Empty until it says. */
  voices: readonly VoiceModelView[];
}

/** What one half of the plan shows under its headline. */
export function PitchBody({ pitch, voices }: PitchBodyProps) {
  if (pitch === 'voices') return <PitchVoices voices={voices} />;

  return (
    <View className="gap-8">
      <PlanBenefits />
      <TrustLine text={TRUST_LINE} />
    </View>
  );
}
