/**
 * How far a month of Neurons goes in messages.
 *
 * Plans differ only in how many Neurons they give, so this is the one thing
 * there is to compare them by. Samwell picks a brain for each message, so
 * what one costs depends on the question: a quick one is answered by a light
 * brain for a couple of Neurons, a hard one by a strong brain for many more.
 * So the answer is a range, never one number.
 *
 * Estimates, from the 1.7.0 forecast of a typical turn (about 2 Neurons
 * where the router mostly picks light brains, about 14 where half of them are
 * the strongest). The charge is always the real cost of the turn.
 *
 * Pure, so it can be tested on its own.
 */
import { CREDIT_PLANS, type PlanId } from 'samwell-shared';

/** What a message costs in Neurons, by how hard the questions are. Cheapest first. */
export const MESSAGE_MIXES = [
  { key: 'quick', label: 'Mostly quick questions', neurons: 2.5 },
  { key: 'mixed', label: 'A bit of both', neurons: 5 },
  { key: 'hard', label: 'Mostly hard ones', neurons: 14 },
] as const;

/**
 * Down to two figures: 178 is 170 and 2,142 is 2,100. Down, never up, because
 * a number somebody is deciding on should under-promise, and two figures
 * because the estimate cannot back a third.
 */
export function roundDownToTwoFigures(value: number): number {
  if (!(value > 0)) return 0;
  const whole = Math.floor(value);
  const step = 10 ** Math.max(0, String(whole).length - 2);
  return Math.floor(whole / step) * step;
}

/** About how many messages a plan's month holds, at this cost a message. */
export function messagesFor(plan: PlanId, neuronsEach: number): number {
  return roundDownToTwoFigures(CREDIT_PLANS[plan].monthlyCredits / neuronsEach);
}

/** The month at its shortest and its longest, written: "170 to 1,000". */
export function messageRange(plan: PlanId): { fewest: string; most: string } {
  const costs = MESSAGE_MIXES.map((mix) => mix.neurons);
  return {
    fewest: messagesFor(plan, Math.max(...costs)).toLocaleString('en-US'),
    most: messagesFor(plan, Math.min(...costs)).toLocaleString('en-US'),
  };
}
