import { NO_PLAN_BALANCE, type CreditBalance } from 'samwell-shared';
import { describe, expect, it } from 'vitest';

import { usageSummary } from '../usage-summary';

const balance: CreditBalance = {
  ...NO_PLAN_BALANCE,
  plan: 'maester',
  source: 'subscription',
  balance: 2140,
  available: 2140,
  grant: 2500,
  periodEndsAt: '2027-01-11T10:00:00.000Z',
};
const spend = { chats: 820, listening: 540, transcripts: 80 };
const read = (over: Partial<Parameters<typeof usageSummary>[0]> = {}) =>
  usageSummary({ balance, spend, lifecycle: null, listeningHours: 37, ...over });

describe('usageSummary', () => {
  it('says what is left out of what there was, and what the rest went on', () => {
    const summary = read();
    expect(summary.left).toBe('2,140');
    expect(summary.total).toBe('3,580');
    expect(summary.spent.map((line) => [line.label, line.amount])).toEqual([
      ['Chats', '820'],
      ['Listening', '540'],
      ['Podcast transcripts', '80'],
    ]);
  });

  it('draws a bar that starts full and drains', () => {
    expect(read({ spend: { chats: 0, listening: 0, transcripts: 0 } }).leftShare).toBe(1);
    expect(read().leftShare).toBeCloseTo(2140 / 3580);
    expect(read({ balance: { ...balance, balance: 0, available: 0 } }).leftShare).toBe(0);
  });

  it('does not show what a running reply holds as spent', () => {
    const held = read({ balance: { ...balance, reserved: 64, available: 2140 - 64 } });
    expect(held).toEqual(read());
  });

  it('lists nothing that was not spent on', () => {
    expect(read({ spend: { chats: 5, listening: 0, transcripts: 0 } }).spent).toHaveLength(1);
  });

  it('measures against the month when the server does not say what was spent', () => {
    const summary = read({ spend: null });
    expect(summary.total).toBe('2,500');
    expect(summary.spent).toEqual([]);
  });

  it('puts what is left into messages and hours', () => {
    const { enough } = read();
    expect(enough?.messages).toBe('210');
    expect(enough?.listening).toMatchObject({ value: '32' });
  });

  it('fits fewer messages in the same neurons when he thinks deeply', () => {
    expect(read({ depth: 'deep' }).enough?.messages).toBe('71');
    expect(read({ depth: 'everyday' }).enough?.messages).toBe(read().enough?.messages);
  });

  it('offers no figures with nothing left, and says it is low', () => {
    const summary = read({ balance: { ...balance, balance: 0, available: 0 } });
    expect(summary.enough).toBeNull();
    expect(summary.low).toBe(true);
  });

  it('says when it resets, or when the plan ends', () => {
    expect(read().resets).toMatch(/^Resets on .+\. Unused neurons roll over\.$/);
    const ending = {
      plan: 'maester' as const,
      willRenew: false,
      expiresAt: '2027-01-11T10:00:00.000Z',
      unsubscribeDetectedAt: null,
      billingIssueDetectedAt: null,
    };
    expect(read({ lifecycle: ending }).resets).toMatch(/^Your plan ends on /);
  });
});
