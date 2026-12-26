import { describe, expect, it } from 'vitest';

import { passageAround } from '../passage';

const first = 'The best way of avenging thyself is not to become like the wrong doer.';
const second = 'Take pleasure in one thing and rest in it.';
// Paragraphs are counted with a two-character separator between them.
const paragraphs = [
  { start: 0, text: first },
  { start: first.length + 2, text: second },
];

describe('passageAround', () => {
  it('splits at a paragraph boundary', () => {
    expect(passageAround(paragraphs, first.length + 2)).toEqual({ before: first, after: second });
  });

  it('moves a mark inside a word back to the word start', () => {
    const cursor = first.indexOf('avenging') + 3;
    const p = passageAround(paragraphs, cursor);
    expect(p?.before).toBe('The best way of');
    expect(p?.after.startsWith('avenging thyself')).toBe(true);
  });

  it('has nothing before the mark at a section start', () => {
    expect(passageAround(paragraphs, 0)?.before).toBe('');
  });

  it('is null with nothing left after the mark', () => {
    expect(passageAround(paragraphs, 10_000)).toBeNull();
  });

  it('accepts paragraphs out of order', () => {
    expect(passageAround([...paragraphs].reverse(), first.length + 2)?.before).toBe(first);
  });

  it('cuts long text on whole words', () => {
    const long = Array.from({ length: 200 }, (_, i) => `word${i}`).join(' ');
    const p = passageAround([{ start: 0, text: long }], long.length / 2);
    expect(p).not.toBeNull();
    expect(p!.before.length).toBeLessThanOrEqual(110);
    expect(p!.after.length).toBeLessThanOrEqual(340);
    expect(p!.before.startsWith('word')).toBe(true);
    expect(long.includes(` ${p!.after} `)).toBe(true);
  });
});
