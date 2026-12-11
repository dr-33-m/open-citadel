/**
 * What the paywall sells, in its two halves.
 *
 * One plan buys both, and which half leads depends on where somebody hit the
 * wall: Samwell as a mentor, or books read aloud. The other half is one tap
 * away, behind "all included", so neither screen has to say everything.
 *
 * Pure, so it can be tested on its own.
 */
import type { VoiceModelView } from 'samwell-shared';

export type Pitch = 'mentor' | 'voices';

export const PITCH_COPY: Record<Pitch, { title: string; line: string; sheetTitle: string }> = {
  mentor: {
    title: 'Personal mentor.',
    line: 'Samwell guides you with the best AI brains.',
    sheetTitle: '+ Personal Mentor',
  },
  voices: {
    title: 'Instant audiobooks.',
    line: 'Your books and blogs read lively.',
    sheetTitle: '+ Instant Audiobooks',
  },
};

export function otherPitch(pitch: Pitch): Pitch {
  return pitch === 'mentor' ? 'voices' : 'mentor';
}

export type BenefitKey = 'patterns' | 'check' | 'follow' | 'listen';

/** What he does for you: what you get first, then how he does it. */
export const BENEFITS: readonly { key: BenefitKey; title: string; how: string }[] = [
  { key: 'patterns', title: 'Spot what keeps coming up', how: 'He studies all your highlights and notes' },
  { key: 'check', title: 'Know if an idea holds up', how: 'He searches the web and checks the facts' },
  { key: 'follow', title: 'Actually follow through', how: 'He turns ideas into goals and tracks them' },
  { key: 'listen', title: 'Keep learning on the move', how: 'He reads to you in lifelike voices' },
];

/** Under the benefits, beside the padlock. */
export const TRUST_LINE = 'Your books and chats stay on your phone.';

/** The three voices the paywall lets you hear, one of each kind. */
const SHOWCASE = [
  { maker: 'ElevenLabs', voice: 'george', mood: 'Rich and steady' },
  { maker: 'Google', voice: 'kore', mood: 'Warm and bright' },
  { maker: 'Kokoro', voice: 'af_heart', mood: 'Calm and clear' },
] as const;

export interface ShowcaseVoice {
  modelId: string;
  voice: string;
  mood: string;
}

/** Those of the three the server offers, each on the first version that has it. */
export function showcaseVoices(models: readonly VoiceModelView[]): ShowcaseVoice[] {
  return SHOWCASE.flatMap(({ maker, voice, mood }) => {
    for (const model of models) {
      if (model.maker !== maker) continue;
      const id = model.voices.find((candidate) => candidate.toLowerCase() === voice);
      if (id) return [{ modelId: model.id, voice: id, mood }];
    }
    return [];
  });
}
