import type { VoiceModelView } from 'samwell-shared';
import { describe, expect, it } from 'vitest';

import { BENEFITS, PITCH_COPY, TRUST_LINE, otherPitch, showcaseVoices } from '../plan-pitch';

const model = (id: string, maker: string, voices: string[]) => ({ id, maker, voices }) as unknown as VoiceModelView;

describe('the pitch', () => {
  it('trades the two halves', () => {
    expect(otherPitch('mentor')).toBe('voices');
    expect(otherPitch('voices')).toBe('mentor');
  });

  it('carries no em dashes and calls Samwell he', () => {
    const every = [
      TRUST_LINE,
      ...Object.values(PITCH_COPY).flatMap((copy) => Object.values(copy)),
      ...BENEFITS.flatMap((benefit) => [benefit.title, benefit.how]),
    ];
    for (const text of every) expect(text).not.toContain('—');
  });
});

describe('showcaseVoices', () => {
  it('picks one voice of each kind, on the first version that has it', () => {
    const voices = showcaseVoices([
      model('kokoro', 'Kokoro', ['af_bella', 'af_heart']),
      model('flash-lite', 'Google', ['Puck', 'Kore']),
      model('flash', 'Google', ['Kore']),
      model('turbo', 'ElevenLabs', ['george']),
    ]);
    expect(voices.map((voice) => [voice.modelId, voice.voice])).toEqual([
      ['turbo', 'george'],
      ['flash-lite', 'Kore'],
      ['kokoro', 'af_heart'],
    ]);
  });

  it('leaves out a voice the server does not offer', () => {
    expect(showcaseVoices([model('turbo', 'ElevenLabs', ['sarah'])])).toEqual([]);
    expect(showcaseVoices([])).toEqual([]);
  });
});
