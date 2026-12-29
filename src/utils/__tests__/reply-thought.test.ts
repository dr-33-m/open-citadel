import { describe, expect, it } from 'vitest';

import { replyThought, replyThoughtTitle } from '../reply-thought';
import { parseActivity, serializeActivity, withBrain } from '../turn-activity';

const brain = { modelId: 'anthropic/claude-sonnet-5.5', label: 'Claude Sonnet 5.5' };
const thought = { text: 'Hm.', seconds: 8 };

describe('replyThought', () => {
  it('has something to say when he thought, when the brain is known, or both', () => {
    expect(replyThought({ steps: [], sources: [], thought })).toEqual({ thought, brain: null });
    expect(replyThought({ steps: [], sources: [], brain })).toEqual({ thought: null, brain: 'Claude Sonnet 5.5' });
    expect(replyThought({ steps: [], sources: [], thought, brain })).toEqual({ thought, brain: 'Claude Sonnet 5.5' });
  });

  it('is nothing for a reply with neither', () => {
    expect(replyThought(null)).toBeNull();
    expect(replyThought({ steps: [], sources: [] })).toBeNull();
  });
});

describe('replyThoughtTitle', () => {
  it('says how long and with which brain', () => {
    expect(replyThoughtTitle('Thought for 8 seconds', 'Claude Sonnet 5.5')).toBe(
      'Thought for 8 seconds with Claude Sonnet 5.5',
    );
  });

  it('says who answered when there was no thinking', () => {
    expect(replyThoughtTitle(null, 'Claude Haiku 5.5')).toBe('Answered with Claude Haiku 5.5');
  });

  it('says only how long on a reply from the phone', () => {
    expect(replyThoughtTitle('Thought for 8 seconds', null)).toBe('Thought for 8 seconds');
  });
});

describe('a brain kept with a reply', () => {
  it('is enough on its own to be kept', () => {
    expect(parseActivity(serializeActivity(withBrain(null, brain)))).toEqual({ steps: [], sources: [], brain });
  });

  it('is dropped if it cannot be read, without losing the rest', () => {
    const raw = JSON.stringify({ steps: [], sources: [], thought, brain: { modelId: 'x' } });
    expect(parseActivity(raw)).toEqual({ steps: [], sources: [], thought });
  });

  it('changes nothing when there is none', () => {
    expect(withBrain(null, null)).toBeNull();
  });
});
