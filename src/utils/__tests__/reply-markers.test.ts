import { describe, expect, it } from 'vitest';

import { plainReply, replyMarkerPattern, replyPreview } from '../reply-markers';

describe('plainReply', () => {
  it('drops the cards and closes the gaps they leave', () => {
    const reply = 'You have two unstarted books:\n\n- "My Life and Work"\n\n[[book:bk-1]]\n\n[[book:bk-2]]\n\nWant me to queue one?';
    expect(plainReply(reply)).toBe('You have two unstarted books:\n\n- "My Life and Work"\n\nWant me to queue one?');
  });

  it('drops highlight and thought markers, keeps markdown', () => {
    expect(plainReply('**Yes.** You marked this: [[ref:highlight:hl-9]] and [[suggest:thought:s-1]]')).toBe(
      '**Yes.** You marked this: and',
    );
  });

  it('keeps a nested list indented', () => {
    expect(plainReply('- one\n  - two')).toBe('- one\n  - two');
  });

  it('leaves a reply without markers alone', () => {
    expect(plainReply('  Just words.  ')).toBe('Just words.');
  });
});

describe('replyMarkerPattern', () => {
  it('names the kind and the id', () => {
    const match = replyMarkerPattern().exec('see [[ref:thought:th-1]]');
    expect(match?.slice(1)).toEqual(['ref', 'thought', undefined, 'th-1']);
  });

  it('reads a show and an episode as cards', () => {
    const matches = [...'a [[podcast:pod-1]] and [[episode:ep-2]]'.matchAll(replyMarkerPattern())];
    expect(matches.map((m) => [m[3], m[4]])).toEqual([
      ['podcast', 'pod-1'],
      ['episode', 'ep-2'],
    ]);
  });

  it('copies a reply without its show and episode cards', () => {
    expect(plainReply('Try this one:\n\n[[episode:ep-2]]\n\nfrom [[podcast:pod-1]].')).toBe('Try this one:\n\nfrom .');
  });
});

describe('replyPreview', () => {
  it('drops markers and the space before a full stop', () => {
    expect(replyPreview('Yes, you have *Dune* [[book:bk-1]]. Enjoy.')).toBe('Yes, you have Dune. Enjoy.');
  });

  it('shows markdown as the words it wraps', () => {
    expect(replyPreview('The latest is **v26 (LTS)**, see [the notes](https://x.test/a).')).toBe(
      'The latest is v26 (LTS), see the notes.',
    );
  });

  it('makes one line of a list', () => {
    expect(replyPreview('## Your books\n\n- _Dune_\n- `Walden`\n1. Emma')).toBe('Your books Dune Walden Emma');
  });

  it('leaves underscores and stars that are not markdown', () => {
    expect(replyPreview('set snake_case_name to 2 * 3 * 4')).toBe('set snake_case_name to 2 * 3 * 4');
  });
});
