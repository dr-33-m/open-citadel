/**
 * The cloud voices as a reader chooses them: a chip for each kind
 * (`voice-kinds`) with how long a month lasts on it.
 *
 * Pure, so it can be tested on its own.
 */
import type { PlanId, VoiceModelView } from 'samwell-shared';

import { hoursOn } from '@/features/tts/utils/cloud-voice-cards';
import { kindRank, tierName } from '@/features/tts/utils/voice-kinds';
import { listeningTime } from '@/utils/format';

/** One kind of voice, as its chip reads: "STUDIO", "54 MIN A MONTH". */
export interface VoiceTier {
  value: string;
  label: string;
  detail: string | null;
}

/** A chip for every maker the server offers. The time is the longest any of its versions lasts. */
export function voiceTiers(models: readonly VoiceModelView[], plan: PlanId | null): VoiceTier[] {
  const makers = [...new Set(models.map((model) => model.maker))].sort((a, b) => kindRank(a) - kindRank(b));
  return makers.map((maker) => {
    const hours = models
      .filter((model) => model.maker === maker)
      .map((model) => hoursOn(model, plan))
      .filter((value): value is number => value != null);
    return {
      value: maker,
      label: tierName(maker).toUpperCase(),
      detail: hours.length ? `${listeningTime(Math.max(...hours)).short} A MONTH` : null,
    };
  });
}
