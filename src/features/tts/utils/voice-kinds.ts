/**
 * The cloud voices as a reader knows them: three kinds, named for how they
 * sound rather than for who makes them, and for a kind with two qualities,
 * Standard and High.
 *
 * The server's own names ("Gemini Flash Lite", "Eleven v4 Turbo") are for
 * the people who run it, so nothing here shows them.
 *
 * Pure, so it can be tested on its own.
 */
import type { VoiceModelView } from 'samwell-shared';

interface VoiceKind {
  maker: string;
  name: string;
  /** What each quality is like, the one that lasts longest first. */
  about: readonly string[];
}

/** In the order they are offered: the one that lasts longest first. */
const KINDS: readonly VoiceKind[] = [
  { maker: 'Kokoro', name: 'Everyday', about: ['Clear, natural reading that goes the furthest.'] },
  {
    maker: 'Google',
    name: 'Expressive',
    about: ['Clear and natural, and it lasts.', 'Richer reading, with more feeling in it.'],
  },
  {
    maker: 'ElevenLabs',
    name: 'Studio',
    about: ['Lifelike voices that start quickly.', 'The most lifelike reading there is. It uses the most neurons.'],
  },
];

const QUALITIES = ['Standard', 'High', 'Highest'];

/** The kind's name. A maker not listed keeps its own. */
export function tierName(maker: string): string {
  return KINDS.find((kind) => kind.maker === maker)?.name ?? maker;
}

/** Where a maker's kind sits in the row. One not listed goes after the rest. */
export function kindRank(maker: string): number {
  const at = KINDS.findIndex((kind) => kind.maker === maker);
  return at === -1 ? KINDS.length : at;
}

/** Where a version stands among its kind's, by how long a month lasts on it: the longest is 0. */
function qualityRank(model: VoiceModelView, models: readonly VoiceModelView[]): number {
  return models.filter((other) => other.maker === model.maker && (other.hours ?? 0) > (model.hours ?? 0)).length;
}

/** "Standard" or "High". */
export function qualityName(model: VoiceModelView, models: readonly VoiceModelView[]): string {
  return QUALITIES[qualityRank(model, models)] ?? QUALITIES[QUALITIES.length - 1];
}

/** A version's title and its one line, as its "i" says them: "Studio, High". */
export function versionWords(model: VoiceModelView, models: readonly VoiceModelView[]): { title: string; line: string } {
  const kind = KINDS.find((candidate) => candidate.maker === model.maker);
  const single = models.filter((other) => other.maker === model.maker).length < 2;
  const name = tierName(model.maker);
  return {
    title: single ? name : `${name}, ${qualityName(model, models)}`,
    line: kind?.about[qualityRank(model, models)] ?? model.description,
  };
}
