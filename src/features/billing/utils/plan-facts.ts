/**
 * How far a month of Neurons goes in messages.
 *
 * Plans differ only in how many Neurons they give, so this is the one thing
 * there is to compare them by. Samwell picks a brain for each message, so
 * what one costs depends on the question: a follow-up is cheap, while the
 * first message of a chat, or one where he has a job to do, costs several
 * times that. So the answer is a range, never one number.
 *
 * Measured on the 1.7.0 preview (11 December 2026), after his tools were
 * loaded on demand and his instructions trimmed: on the router's default a
 * follow-up was 12 Neurons, a chat's first message 34, and a job that needed a
 * tool fetched 60 or more. Everyday asks the router to spend less, and came to
 * about two thirds of that over the same questions. These are Everyday's;
 * Deep is about three times them (`DEEP_COST_FACTOR`). Measure again if what
 * goes with a message, or what answers, changes much. The charge is always
 * the real cost of the turn.
 *
 * Pure, so it can be tested on its own.
 */
import { CREDIT_PLANS, type PlanId } from 'samwell-shared';

/** What a message costs in Neurons, by how hard the questions are. Cheapest first. */
export const MESSAGE_MIXES = [
  { key: 'quick', label: 'Mostly quick questions', neurons: 8 },
  { key: 'mixed', label: 'A bit of both', neurons: 10 },
  { key: 'hard', label: 'Mostly hard ones', neurons: 50 },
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

/** The month at its shortest and its longest, written: "50 to 310". */
export function messageRange(plan: PlanId): { fewest: string; most: string } {
  const costs = MESSAGE_MIXES.map((mix) => mix.neurons);
  return {
    fewest: messagesFor(plan, Math.max(...costs)).toLocaleString('en-US'),
    most: messagesFor(plan, Math.min(...costs)).toLocaleString('en-US'),
  };
}
