import { describe, expect, it } from 'vitest';

import { messageRange, messagesFor, roundDownToTwoFigures } from '../plan-facts';

describe('roundDownToTwoFigures', () => {
  it('rounds down, never up', () => {
    expect(roundDownToTwoFigures(178.6)).toBe(170);
    expect(roundDownToTwoFigures(2_142)).toBe(2_100);
    expect(roundDownToTwoFigures(12_000)).toBe(12_000);
    expect(roundDownToTwoFigures(99.9)).toBe(99);
    expect(roundDownToTwoFigures(7)).toBe(7);
    expect(roundDownToTwoFigures(0)).toBe(0);
    expect(roundDownToTwoFigures(-5)).toBe(0);
  });
});

describe('messageRange', () => {
  it('runs from a month of hard questions to a month of quick ones', () => {
    expect(messageRange('maester')).toEqual({ fewest: '170', most: '1,000' });
    expect(messageRange('grand_maester')).toEqual({ fewest: '710', most: '4,000' });
    expect(messageRange('archmaester')).toEqual({ fewest: '2,100', most: '12,000' });
  });

  it('goes further on a bigger plan', () => {
    expect(messagesFor('archmaester', 5)).toBeGreaterThan(messagesFor('grand_maester', 5));
    expect(messagesFor('grand_maester', 5)).toBeGreaterThan(messagesFor('maester', 5));
  });
});
