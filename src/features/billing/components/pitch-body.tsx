import React from 'react';
import type { VoiceModelView } from 'samwell-shared';

import { PitchVoices } from '@/features/billing/components/pitch-voices';
import { PlanBenefits } from '@/features/billing/components/plan-benefits';
import type { Pitch } from '@/features/billing/utils/plan-pitch';

export interface PitchBodyProps {
  pitch: Pitch;
  /** The cloud voices the server offers. Empty until it says. */
  voices: readonly VoiceModelView[];
}

/** What one half of the plan shows under its headline. */
export function PitchBody({ pitch, voices }: PitchBodyProps) {
  if (pitch === 'voices') return <PitchVoices voices={voices} />;

  return <PlanBenefits />;
}
