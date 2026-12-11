/**
 * What the two depths are called, and what each is for. One place, so the
 * switch and its sheets say the same thing.
 *
 * The switch itself says only the name and what it costs. What each is for
 * is behind its "i". In the app he has brains, never models, and he uses them.
 *
 * Pure, so it can be tested on its own.
 */
import { DEEP_COST_FACTOR, type Depth } from 'samwell-shared';

import type { Choice } from '@/components/choice-chips';
import type { InfoContent } from '@/components/info-sheet';

export const DEPTH_LABEL = 'THINKING EFFORT';

export const DEPTH_CHOICES: Choice<Depth>[] = [
  { value: 'everyday', label: 'EVERYDAY', detail: 'LASTS LONGEST' },
  { value: 'deep', label: 'DEEP', detail: `${DEEP_COST_FACTOR}× THE NEURONS` },
];

/** What each one's "i" opens. */
export const DEPTH_INFO: Record<Depth, InfoContent> = {
  everyday: {
    label: DEPTH_LABEL,
    title: 'Everyday',
    line: 'Quick, capable answers for most things.',
    points: ['Your neurons last longer.', 'The right choice for chatting, discussing your reading and planning goals.'],
  },
  deep: {
    label: DEPTH_LABEL,
    title: 'Deep',
    line: 'More effort on hard problems, numbers and big questions.',
    points: [
      'He uses more careful brains when a question is hard.',
      `Uses about ${DEEP_COST_FACTOR} times the neurons, and more on the hard ones.`,
      'You can switch back at any time.',
    ],
  },
};
