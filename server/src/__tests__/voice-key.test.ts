import { describe, expect, it } from 'vitest';

import { voiceApiKey } from '../voice-key.js';

describe('voiceApiKey', () => {
  it('uses the voice key when there is one', () => {
    expect(voiceApiKey({ OPENROUTER_VOICE_API_KEY: 'voice', OPENROUTER_API_KEY: 'chat' })).toBe('voice');
  });

  it('falls back to the chat key, so nothing changes until it is set', () => {
    expect(voiceApiKey({ OPENROUTER_API_KEY: 'chat' })).toBe('chat');
  });

  it('treats a blank voice key as not set', () => {
    expect(voiceApiKey({ OPENROUTER_VOICE_API_KEY: '  ', OPENROUTER_API_KEY: 'chat' })).toBe('chat');
    expect(voiceApiKey({ OPENROUTER_VOICE_API_KEY: '', OPENROUTER_API_KEY: 'chat' })).toBe('chat');
  });

  it('is undefined when neither is set', () => {
    expect(voiceApiKey({})).toBeUndefined();
  });

  it('works with a voice key alone', () => {
    expect(voiceApiKey({ OPENROUTER_VOICE_API_KEY: 'voice' })).toBe('voice');
  });
});
