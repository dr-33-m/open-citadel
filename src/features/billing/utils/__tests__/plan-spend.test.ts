import { describe, expect, it } from 'vitest';
import { CLOUD_VOICE_CATALOG, CREDIT_PLANS, PLAN_ORDER, listeningHours, type VoiceFigures } from 'samwell-shared';

import { planMessages, planVoices } from '../plan-spend';

const VOICES = {
  defaultModelId: null,
  models: CLOUD_VOICE_CATALOG.map((model) => ({
    id: model.id,
    label: model.label,
    maker: model.maker,
    description: model.description,
    speedSupported: model.speedSupported,
    maxCharacters: model.maxCharacters,
    voices: model.voices,
    defaultVoice: model.defaultVoice,
    chapterCredits: 17,
    hours: null,
    hoursByPlan: Object.fromEntries(
      PLAN_ORDER.map((plan) => [plan, Math.round((listeningHours(plan, model) as number) * 10) / 10]),
    ),
  })),
  byPlan: {} as VoiceFigures['byPlan'],
} satisfies VoiceFigures;

describe('planMessages', () => {
  it('says how far a month goes as a range, and by kind of question', () => {
    const side = planMessages(CREDIT_PLANS.maester);
    expect(side.figure).toEqual({ value: '170–1,000', unit: 'messages' });
    expect(side.rows.map((row) => row.value)).toEqual(['≈ 1,000', '≈ 500', '≈ 170']);
    expect(planMessages(CREDIT_PLANS.archmaester).figure.value).toBe('2,100–12,000');
  });
});

describe('planVoices', () => {
  it('lists every voice with the hours this plan buys, minutes for under an hour', () => {
    const side = planVoices(CREDIT_PLANS.maester, VOICES);
    expect(side?.rows).toHaveLength(CLOUD_VOICE_CATALOG.length);
    expect(side?.rows[0]).toEqual({ key: 'hexgrad/kokoro-82m', name: 'Kokoro', value: '≈ 60 hours' });
    expect(side?.rows.at(-1)?.value).toBe('≈ 54 minutes');
    expect(side?.figure).toEqual({ value: 'Up to 60', unit: 'hours read aloud' });
  });

  it('lists the same voices on every plan, lasting longer on a bigger one', () => {
    const rows = PLAN_ORDER.map((plan) => planVoices(CREDIT_PLANS[plan], VOICES)?.rows.map((row) => row.name));
    expect(rows[1]).toEqual(rows[0]);
    expect(rows[2]).toEqual(rows[0]);
    expect(planVoices(CREDIT_PLANS.grand_maester, VOICES)?.figure.value).toBe('Up to 239');
  });

  it('is nothing without the server’s voices', () => {
    expect(planVoices(CREDIT_PLANS.maester, null)).toBeNull();
    expect(planVoices(CREDIT_PLANS.maester, { ...VOICES, models: [] })).toBeNull();
  });
});

describe('the words', () => {
  it('never names a brain, and never uses an em dash', () => {
    for (const plan of PLAN_ORDER) {
      for (const side of [planMessages(CREDIT_PLANS[plan]), planVoices(CREDIT_PLANS[plan], VOICES)]) {
        const text = JSON.stringify(side);
        expect(text).not.toMatch(/Claude|GPT|Gemini Pro|Opus|Sonnet/);
        expect(text).not.toContain('—');
      }
    }
  });
});
