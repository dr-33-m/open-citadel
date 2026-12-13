import { describe, expect, it } from 'vitest';
import type { VoiceFigures, VoiceModelView } from 'samwell-shared';

import { bookVoice } from '@/features/audiobook/utils/book-voice';

const model = (id: string, voices: string[]): VoiceModelView => ({
  id,
  label: id,
  maker: id,
  description: '',
  speedSupported: false,
  maxCharacters: 1500,
  voices,
  defaultVoice: voices[0],
  chapterCredits: 10,
  hours: 10,
  hoursByPlan: {},
});

const figures: VoiceFigures = {
  defaultModelId: 'kokoro',
  models: [model('kokoro', ['af_heart', 'am_adam']), model('eleven', ['rachel'])],
  byPlan: {} as VoiceFigures['byPlan'],
};

describe('bookVoice', () => {
  it('keeps the reader’s last cloud voice, whichever plan they are on', () => {
    expect(bookVoice('cloud:kokoro:am_adam', figures, 'maester')?.key).toBe('cloud:kokoro:am_adam');
    expect(bookVoice('cloud:eleven:rachel', figures, 'maester')?.key).toBe('cloud:eleven:rachel');
  });

  it('falls to the default when none was chosen, or the voice is no longer offered', () => {
    expect(bookVoice(null, figures, 'maester')?.key).toBe('cloud:kokoro:af_heart');
    expect(bookVoice('cloud:gone:somebody', figures, 'maester')?.key).toBe('cloud:kokoro:af_heart');
  });

  it('has no voice without a plan', () => {
    expect(bookVoice('cloud:kokoro:am_adam', figures, null)).toBeNull();
  });

  it('trusts the stored voice when the catalogue is not to hand', () => {
    expect(bookVoice('cloud:kokoro:am_adam', null, null)).toEqual({ key: 'cloud:kokoro:am_adam', model: null });
    expect(bookVoice(null, null, 'maester')).toBeNull();
  });
});
