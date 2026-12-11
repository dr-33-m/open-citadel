import type { VoiceModelView } from 'samwell-shared';
import { describe, expect, it } from 'vitest';

import { tierName } from '@/features/tts/utils/voice-kinds';
import { voiceTiers, voicesOnPage } from '@/features/tts/utils/voice-tiers';

const model = (maker: string, hours: number | null) =>
  ({ id: `${maker}-${hours}`, maker, hours, hoursByPlan: {} }) as unknown as VoiceModelView;

describe('voiceTiers', () => {
  it('names each maker for how it sounds, the one that lasts longest first', () => {
    const tiers = voiceTiers(
      [model('Kokoro', 37), model('Google', 2.4), model('Google', 3.7), model('ElevenLabs', 0.9), model('ElevenLabs', 0.5)],
      null,
    );
    expect(tiers.map((tier) => tier.label)).toEqual(['EVERYDAY', 'EXPRESSIVE', 'STUDIO']);
    expect(tiers.map((tier) => tier.value)).toEqual(['Kokoro', 'Google', 'ElevenLabs']);
    expect(tiers[0].detail).toBe('37 H A MONTH');
    expect(tiers[2].detail).toBe('54 MIN A MONTH');
  });

  it('keeps the name of a maker it does not know, after the others', () => {
    expect(tierName('Acme')).toBe('Acme');
    expect(voiceTiers([model('Acme', null), model('Kokoro', 1)], null).map((tier) => tier.value)).toEqual(['Kokoro', 'Acme']);
    expect(voiceTiers([model('Acme', null)], null)[0].detail).toBeNull();
  });
});

describe('voicesOnPage', () => {
  const voices = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

  it('shows the first few', () => {
    expect(voicesOnPage(voices, 'b')).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('brings in the chosen one from further down', () => {
    expect(voicesOnPage(voices, 'g')).toEqual(['a', 'b', 'c', 'd', 'g']);
  });

  it('ignores a choice that is not in the list', () => {
    expect(voicesOnPage(voices, 'z')).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(voicesOnPage(['a'], 'a')).toEqual(['a']);
  });
});
