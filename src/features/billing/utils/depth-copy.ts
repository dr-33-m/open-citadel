/**
 * What the two depths are called, and what each is for. One place, so the
 * switch and anything that mentions them say the same thing.
 *
 * Pure, so it can be tested on its own.
 */
import type { Choice } from '@/components/choice-chips';
import { DEEP_COST_FACTOR, type Depth } from 'samwell-shared';

export const DEPTH_LABEL = 'HOW HE THINKS';

export const DEPTH_CHOICES: Choice<Depth>[] = [
  { value: 'everyday', label: 'EVERYDAY', detail: 'LASTS LONGEST' },
  { value: 'deep', label: 'DEEP', detail: `ABOUT ${DEEP_COST_FACTOR}× THE NEURONS` },
];

/** One line under the switch, for the one chosen. */
export const DEPTH_ABOUT: Record<Depth, string> = {
  everyday: 'Quick, capable answers. Your neurons go the furthest.',
  deep: `More careful with hard problems, numbers and big questions. Uses about ${DEEP_COST_FACTOR} times the neurons, more on the hard ones.`,
};
