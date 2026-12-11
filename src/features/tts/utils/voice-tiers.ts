/**
 * The cloud voices as a reader chooses them: three kinds, named for how they
 * sound rather than for who makes them, each with how long a month lasts.
 *
 * Pure, so it can be tested on its own.
 */
import type { PlanId, VoiceModelView } from 'samwell-shared';

import { hoursOn } from '@/features/tts/utils/cloud-voice-cards';
import { listeningTime } from '@/utils/format';

/** By maker, best sounding first. A maker not listed keeps its own name. */
const TIERS: readonly [maker: string, name: string][] = [
  ['ElevenLabs', 'Studio'],
  ['Google', 'Expressive'],
  ['Kokoro', 'Everyday'],
];

export function tierName(maker: string): string {
  return TIERS.find(([known]) => known === maker)?.[1] ?? maker;
}

function rank(maker: string): number {
  const at = TIERS.findIndex(([known]) => known === maker);
  return at === -1 ? TIERS.length : at;
}

/** One kind of voice, as its chip reads: "STUDIO", "54 MIN A MONTH". */
export interface VoiceTier {
  value: string;
  label: string;
  detail: string | null;
}

/** A chip for every maker the server offers. The time is the longest any of its versions lasts. */
export function voiceTiers(models: readonly VoiceModelView[], plan: PlanId | null): VoiceTier[] {
  const makers = [...new Set(models.map((model) => model.maker))].sort((a, b) => rank(a) - rank(b));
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

/** How many voices are on the page before "All voices". */
export const VOICES_ON_PAGE = 5;

/**
 * The voices drawn on the page: the first few, with the chosen one always
 * among them. Choosing one already shown moves nothing.
 */
export function voicesOnPage(voices: readonly string[], selected: string, count = VOICES_ON_PAGE): string[] {
  const first = voices.slice(0, count);
  if (first.includes(selected) || !voices.includes(selected)) return first;
  return [...first.slice(0, count - 1), selected];
}
