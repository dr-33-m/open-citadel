import { describe, expect, it } from 'vitest';

import { replyParts } from '../reply-parts';

describe('replyParts', () => {
  it('leaves a reply with no markers to be drawn whole', () => {
    expect(replyParts('Just words.')).toBeNull();
  });

  it('cuts a reply round its cards', () => {
    expect(replyParts('Here: [[ref:highlight:hl-1]] and [[episode:ep-1]]')).toEqual([
      { kind: 'text', text: 'Here: ' },
      { kind: 'ref', type: 'highlight', id: 'hl-1' },
      { kind: 'text', text: ' and ' },
      { kind: 'podcast', type: 'episode', id: 'ep-1' },
    ]);
  });

  it('gives the full stop after a card back to its sentence', () => {
    expect(replyParts('You have *Dune* [[book:bk-1]]. You are halfway.')).toEqual([
      { kind: 'text', text: 'You have *Dune*.' },
      { kind: 'book', id: 'bk-1' },
      { kind: 'text', text: 'You are halfway.' },
    ]);
  });

  it('does the same for a comma', () => {
    expect(replyParts('In *Dune* [[book:bk-1]], you are halfway.')).toEqual([
      { kind: 'text', text: 'In *Dune*,' },
      { kind: 'book', id: 'bk-1' },
      { kind: 'text', text: 'you are halfway.' },
    ]);
  });

  it('reaches back past two cards in a row', () => {
    expect(replyParts('Try these [[book:a]] [[book:b]].')).toEqual([
      { kind: 'text', text: 'Try these.' },
      { kind: 'book', id: 'a' },
      { kind: 'text', text: ' ' },
      { kind: 'book', id: 'b' },
    ]);
  });

  it('drops punctuation the words already have', () => {
    expect(replyParts('Here it is: [[book:a]].')).toEqual([
      { kind: 'text', text: 'Here it is: ' },
      { kind: 'book', id: 'a' },
    ]);
  });

  it('keeps text that only looks like punctuation', () => {
    expect(replyParts('See [[book:a]] ...and more')).toEqual([
      { kind: 'text', text: 'See ' },
      { kind: 'book', id: 'a' },
      { kind: 'text', text: ' ...and more' },
    ]);
  });
});
