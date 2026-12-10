/**
 * What a month of Neurons goes on, for a plan's info sheet.
 *
 * One balance pays for two things: talking to Samwell and the cloud reading
 * voices. The sheet says so by drawing them as two sides of the same figure,
 * each with how far the whole month would go spent its way. Every plan has
 * every brain and every voice, so neither side lists what a plan includes,
 * only how far it goes.
 *
 * Both sides have the same shape so one pane can draw either. Messages are
 * the estimate in `plan-facts`; hours arrive from the server as figures.
 *
 * Pure, so it can be tested on its own.
 */
import type { CreditPlan, VoiceFigures } from 'samwell-shared';

import { MESSAGE_MIXES, messageRange, messagesFor } from '@/features/billing/utils/plan-facts';
import { listeningTime } from '@/utils/format';

export type PlanSpend = 'messages' | 'voices';

/** A number and what it counts, over a month: "170–1,000", "messages". */
export interface SpendFigure {
  value: string;
  unit: string;
}

export interface PlanSpendSide {
  /** How far the month goes this way, on the side's tile. */
  figure: SpendFigure;
  /** The one line over the list, on why the figure moves. */
  line: string;
  /** How far it goes, case by case: a kind of question, or a voice. */
  rows: { key: string; name: string; value: string }[];
  note: string;
}

export function planMessages(plan: CreditPlan): PlanSpendSide {
  const { fewest, most } = messageRange(plan.id);
  return {
    figure: { value: `${fewest}–${most}`, unit: 'messages' },
    line: 'A harder question uses a stronger brain, and more Neurons.',
    rows: MESSAGE_MIXES.map((mix) => ({
      key: mix.key,
      name: mix.label,
      value: `≈ ${messagesFor(plan.id, mix.neurons).toLocaleString('en-US')}`,
    })),
    note: 'Estimates. Long chats and web searches use more.',
  };
}

/** The voices side, or null when the server sent no cloud voices (an older one, or not yet). */
export function planVoices(plan: CreditPlan, voices: VoiceFigures | null | undefined): PlanSpendSide | null {
  const timed = (voices?.models ?? []).flatMap((model) => {
    const hours = model.hoursByPlan[plan.id];
    return hours == null ? [] : [{ model, hours }];
  });
  if (timed.length === 0) return null;
  const longest = listeningTime(Math.max(...timed.map((voice) => voice.hours)));

  return {
    figure: { value: `Up to ${longest.value}`, unit: `${longest.unit} read aloud` },
    line: 'Every voice is yours. A richer one uses more Neurons.',
    rows: timed.map(({ model, hours }) => {
      const time = listeningTime(hours);
      return { key: model.id, name: model.label, value: `≈ ${time.value} ${time.unit}` };
    }),
    note: 'On-device voices stay free. Neurons pay for the voice, never the book.',
  };
}
