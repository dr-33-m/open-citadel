import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { houseSystemPrompts } from '../run-request.js';

/*
 * The free introduction's counters, against a real database: they bound what the
 * house pays for, so requests sent at once must each spend a turn.
 */
const dir = mkdtempSync(join(tmpdir(), 'samwell-grants-'));
process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
const { claimHouseOnboardingTurn, claimOnboardingTurn, completeOnboardingGrant, db, initDb } = await import('../db.js');

beforeAll(initDb);
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const turnsOf = async (id: string) =>
  Number((await db.execute({ sql: 'SELECT turns FROM onboarding_grants WHERE account_id = ?', args: [id] })).rows[0]?.turns);

describe('the free introduction', () => {
  it('counts every turn, sent one by one or all at once', async () => {
    expect(await claimOnboardingTurn('a')).toEqual({ open: true, turns: 1 });
    expect(await claimOnboardingTurn('a')).toEqual({ open: true, turns: 2 });
    await Promise.all(Array.from({ length: 10 }, () => claimOnboardingTurn('a')));
    expect(await turnsOf('a')).toBe(12);
  });

  it('stops at its ceiling, however the turns were sent', async () => {
    const all = await Promise.all(Array.from({ length: 80 }, () => claimOnboardingTurn('b')));
    const open = all.filter((grant) => grant.open).length;
    expect(open).toBe(60);
    expect(await claimOnboardingTurn('b')).toEqual({ open: false, reason: 'exhausted' });
    // The house carries three introductions in all, this one included.
    const house = await Promise.all(Array.from({ length: 140 }, () => claimHouseOnboardingTurn('b')));
    expect(house.filter(Boolean)).toHaveLength(120);
  });

  it('is over once it is completed', async () => {
    await claimOnboardingTurn('c');
    await completeOnboardingGrant('c');
    expect(await claimOnboardingTurn('c')).toEqual({ open: false, reason: 'completed' });
    expect(await claimHouseOnboardingTurn('c')).toBe(true);
  });
});

describe('houseSystemPrompts', () => {
  it('leaves ordinary notes as they are, and cuts what runs on', () => {
    expect(houseSystemPrompts(['signed in as Ada', 'on Android'])).toEqual(['signed in as Ada', 'on Android']);
    const cut = houseSystemPrompts(['x'.repeat(10_000), 'y'.repeat(10_000), 'z']);
    expect(cut.join('')).toHaveLength(16_000);
  });
});
