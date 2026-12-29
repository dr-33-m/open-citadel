import { describe, expect, it } from 'vitest';

import { offerPeriod, shouldOffer } from '../upgrade-offer';

const JANUARY = '2027-01-10T12:00:00Z';
const FEBRUARY = '2027-02-10T12:00:00Z';

describe('the upgrade offer', () => {
  it('comes once in a period, and again in the next', () => {
    const period = offerPeriod('maester', JANUARY);
    expect(shouldOffer(period, null)).toBe(true);
    expect(shouldOffer(period, period)).toBe(false);
    expect(shouldOffer(offerPeriod('maester', FEBRUARY), period)).toBe(true);
  });

  it('is not made again in the same period after an upgrade', () => {
    expect(shouldOffer(offerPeriod('grand_maester', JANUARY), offerPeriod('maester', JANUARY))).toBe(false);
  });

  it('is never made with nothing bigger to sell', () => {
    expect(offerPeriod('archmaester', JANUARY)).toBeNull();
    expect(offerPeriod(null, JANUARY)).toBeNull();
    expect(shouldOffer(null, null)).toBe(false);
  });
});
