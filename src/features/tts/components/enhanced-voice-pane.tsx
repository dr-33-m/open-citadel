import React from 'react';

import { AiVoiceSection, type AiVoiceSectionProps } from '@/features/tts/components/ai-voice-section';
import { SpeedChips } from '@/features/tts/components/speed-chips';

export interface EnhancedVoicePaneProps {
  /** How this phone copes with the chosen voice box, under that box's line. */
  mark: React.ReactNode;
  section: Omit<AiVoiceSectionProps, 'mark' | 'speed'>;
  /** The chosen voice box has its voices, so there is a speed to set. */
  showSpeed: boolean;
  /** The speeds the chosen voice box can read at, or undefined for the full range. */
  rates: readonly number[] | undefined;
}

/** Everything that belongs to the Enhanced voices: the voice box, its speed, then its voices. */
export function EnhancedVoicePane({ mark, section, showSpeed, rates }: EnhancedVoicePaneProps) {
  return <AiVoiceSection {...section} mark={mark} speed={showSpeed ? <SpeedChips rates={rates} /> : null} />;
}
