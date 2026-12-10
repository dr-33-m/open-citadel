import React from 'react';
import type { CreditPlan, VoiceFigures } from 'samwell-shared';

import { planMessages, planVoices, type PlanSpend, type PlanSpendSide, type SpendFigure } from '@/features/billing/utils/plan-spend';

const LABELS: Record<PlanSpend, string> = { messages: 'MESSAGES', voices: 'VOICES' };

export interface PlanInfoTile {
  key: PlanSpend;
  label: string;
  figure: SpendFigure;
}

/**
 * What a plan's info sheet shows, and the one thing a reader can change in
 * it: which side of the Neurons they are looking at.
 *
 * `opensOn` is the side whoever raised the sheet was asking about (the plans
 * under the Cloud reading voice open on the voices).
 */
export function usePlanInfo({ plan, voices, opensOn }: { plan: CreditPlan; voices: VoiceFigures | null; opensOn: PlanSpend }) {
  const sides: Record<PlanSpend, PlanSpendSide | null> = {
    messages: planMessages(plan),
    voices: planVoices(plan, voices),
  };
  const [chosen, setChosen] = React.useState(opensOn);

  return {
    sides,
    tiles: (['messages', 'voices'] as const).flatMap((key): PlanInfoTile[] => {
      const side = sides[key];
      return side ? [{ key, label: LABELS[key], figure: side.figure }] : [];
    }),
    // No voices from the server yet: the messages are then all there is.
    shown: (sides[chosen] ? chosen : 'messages') as PlanSpend,
    choose: setChosen,
  };
}
