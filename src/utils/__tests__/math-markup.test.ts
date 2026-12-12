import { describe, expect, it } from 'vitest';

import { normalizeMath } from '@/utils/math-markup';

describe('normalizeMath', () => {
  it('leaves text with no maths and no dollars as it was', () => {
    const text = 'A plain **reply**, with a list:\n\n- one\n- two';
    expect(normalizeMath(text)).toBe(text);
  });

  it('turns \\( ... \\) into $...$', () => {
    expect(normalizeMath('Then \\(x \\equiv 3 \\pmod 4\\) holds.')).toBe('Then $x \\equiv 3 \\pmod 4$ holds.');
  });

  it('turns \\[ ... \\] into $...$, keeping it on its own line', () => {
    expect(normalizeMath('So:\n\n\\[ N = 4p_1 \\cdots p_n - 1 \\]\n\nDone.')).toBe(
      'So:\n\n$N = 4p_1 \\cdots p_n - 1$\n\nDone.',
    );
  });

  it('folds a formula set over several lines onto one', () => {
    expect(normalizeMath('\\[\n a = b\n  + c\n\\]')).toBe('$a = b + c$');
  });

  it('turns $$ ... $$ into $...$', () => {
    expect(normalizeMath('$$ e^{i\\pi} + 1 = 0 $$')).toBe('$e^{i\\pi} + 1 = 0$');
  });

  it('keeps $...$ that is already maths', () => {
    expect(normalizeMath('Let $x$ and $p_1$ be primes, and $q \\equiv 1$.')).toBe(
      'Let $x$ and $p_1$ be primes, and $q \\equiv 1$.',
    );
  });

  it('prints money as money', () => {
    expect(normalizeMath('It costs $5 and $10 a month.')).toBe('It costs \\$5 and \\$10 a month.');
    expect(normalizeMath('Just $6.')).toBe('Just \\$6.');
  });

  it('prints a lone dollar sign as a dollar sign', () => {
    expect(normalizeMath('Pay in $ or in euros.')).toBe('Pay in \\$ or in euros.');
  });

  it('does not escape twice', () => {
    expect(normalizeMath('It costs \\$5.')).toBe('It costs \\$5.');
  });

  it('leaves code alone', () => {
    const inline = 'Run `echo $HOME` and `\\(x\\)` as written.';
    expect(normalizeMath(inline)).toBe(inline);
    const fenced = 'Before\n\n```sh\necho "$5" \\[ x \\]\n```\n\nAfter';
    expect(normalizeMath(fenced)).toBe(fenced);
  });

  it('handles an unfinished formula while a reply is still streaming', () => {
    expect(normalizeMath('Then \\(x \\equiv')).toBe('Then \\(x \\equiv');
  });

  it('does both in one reply', () => {
    expect(normalizeMath('For \\(n = 2\\) the price is $5.')).toBe('For $n = 2$ the price is \\$5.');
  });
});
