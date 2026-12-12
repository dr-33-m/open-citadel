/**
 * The Biography page for somebody without Samwell Cloud.
 *
 * His journal is written from conversations held in the cloud, and only those
 * (`planJournalEntry`), so without a plan there is nothing to fill the page.
 * Rather than an empty list, it says what the plan would give. Pure, so the
 * rule and the words can be tested on their own.
 */
import type { SubscriptionStatus } from '@/stores/subscription';

export type MemoryView = 'loading' | 'pitch' | 'list';

/**
 * Which of the page's three states to draw.
 *
 * The pitch only for a reader the server has said holds no plan, and who has
 * nothing kept: a plan that lapsed leaves its notes on the phone, and they
 * stay theirs to read and to forget. `unknown` waits, so a subscriber is never
 * shown a sales page on the first beat of a cold open; the build with no cloud
 * and a server that has not answered fall to the list, as nothing could be
 * sold from either.
 */
export function memoryView({
  loaded,
  status,
  kept,
}: {
  loaded: boolean;
  status: SubscriptionStatus;
  /** How many rows of the biography there are. */
  kept: number;
}): MemoryView {
  if (!loaded || status === 'unknown') return 'loading';
  if (status === 'none' && kept === 0) return 'pitch';
  return 'list';
}

export const MEMORY_PITCH = {
  title: 'Let him get to know you.',
  line: 'Talk with Samwell in the cloud and he jots down what matters to you, so each chat picks up where the last one left off.',
  points: [
    'Your goals, and what you meant to do',
    'What you read, and what stayed with you',
    'The notes stay on this phone. Read them, correct them, or have him forget them',
  ],
  action: 'GET SAMWELL CLOUD',
  /** Said under the plans' headline when this page raises them. */
  wall: 'Getting to know you needs Samwell Cloud.',
} as const;
