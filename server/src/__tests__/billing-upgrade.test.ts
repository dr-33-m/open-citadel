import { createClient, type Client } from '@libsql/client';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CREDIT_PLANS, type PlanId } from 'samwell-shared';

import { createBillingService, type BillingService } from '../billing.js';
import { routeRevenueCatEvent } from '../billing-webhook.js';
import { UPGRADE_MONTH_MS, isUpgrade, monthMsFrom, upgradeCredits, upgradeGrantId } from '../billing-upgrade.js';
import { ensureBillingSchema, USAGE_EVENTS_DDL } from '../db.js';

const NOW = 1_757_400_000_000;
const DAY_MS = 86_400_000;
const SUB = 'sub-upgrader';
const ACCOUNT = `account:${SUB}`;
const MAESTER = CREDIT_PLANS.maester;
const GRAND = CREDIT_PLANS.grand_maester;
const ARCH = CREDIT_PLANS.archmaester;

describe('what an upgrade adds', () => {
  it('is the difference between the two months, for the share of the month left', () => {
    expect(upgradeCredits(MAESTER, GRAND, UPGRADE_MONTH_MS)).toBe(7_500);
    expect(upgradeCredits(MAESTER, GRAND, UPGRADE_MONTH_MS / 2)).toBe(3_750);
    expect(upgradeCredits(MAESTER, GRAND, 10 * DAY_MS)).toBe(2_500);
    expect(upgradeCredits(GRAND, ARCH, 3 * DAY_MS)).toBe(2_000);
  });

  it('is never more than the difference, even in a month longer than thirty days', () => {
    expect(upgradeCredits(MAESTER, GRAND, 31 * DAY_MS)).toBe(7_500);
  });

  it('is nothing when no time is left, or for a smaller plan', () => {
    expect(upgradeCredits(MAESTER, GRAND, 0)).toBe(0);
    expect(upgradeCredits(MAESTER, GRAND, -DAY_MS)).toBe(0);
    expect(upgradeCredits(GRAND, MAESTER, 20 * DAY_MS)).toBe(0);
    expect(upgradeCredits(GRAND, GRAND, 20 * DAY_MS)).toBe(0);
  });

  it('is whole neurons, rounded down', () => {
    expect(Number.isInteger(upgradeCredits(MAESTER, GRAND, 7 * DAY_MS + 12_345))).toBe(true);
    expect(upgradeCredits(MAESTER, GRAND, 1)).toBe(0);
  });

  it('shares by a shorter month where the store runs one, as the Test Store does', () => {
    const fiveMinutes = 5 * 60_000;
    expect(upgradeCredits(MAESTER, GRAND, 3 * 60_000, fiveMinutes)).toBe(4_500);
    expect(monthMsFrom('300000')).toBe(fiveMinutes);
    for (const bad of [undefined, '', 'soon', '0', '-5']) expect(monthMsFrom(bad)).toBe(UPGRADE_MONTH_MS);
  });

  it('only a bigger plan is an upgrade', () => {
    expect(isUpgrade('maester', 'grand_maester')).toBe(true);
    expect(isUpgrade('grand_maester', 'maester')).toBe(false);
    expect(isUpgrade('maester', 'maester')).toBe(false);
    expect(isUpgrade(null, 'maester')).toBe(false);
  });

  it('names one change once, whoever reports it', () => {
    expect(upgradeGrantId('a', 5, 'maester', 'grand_maester')).toBe(upgradeGrantId('a', 5, 'maester', 'grand_maester'));
    expect(upgradeGrantId('a', 5, 'maester', 'grand_maester')).not.toBe(upgradeGrantId('a', 5, 'grand_maester', 'archmaester'));
    expect(upgradeGrantId('a', 5, 'maester', 'grand_maester')).not.toBe(upgradeGrantId('a', 6, 'maester', 'grand_maester'));
  });
});

describe('an upgrade inside a period that has been granted', () => {
  let client: Client;
  let billing: BillingService;
  let dir: string;
  let nowMs: number;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'samwell-upgrade-'));
    client = createClient({ url: `file:${join(dir, 'test.db')}` });
    await client.execute(USAGE_EVENTS_DDL);
    await ensureBillingSchema(client);
    nowMs = NOW;
    billing = createBillingService({ client, now: () => nowMs });
  });

  afterEach(() => {
    client.close();
    rmSync(dir, { recursive: true, force: true });
  });

  /** A reader who has been granted this period on `plan`, with `leftDays` of it still to run. */
  async function granted(plan: PlanId, leftDays: number): Promise<number> {
    const periodEndMs = NOW + leftDays * DAY_MS;
    await billing.grantMonthly({ accountId: ACCOUNT, plan, periodEndMs });
    return periodEndMs;
  }

  async function row(): Promise<{ plan: string; balance: number; periodEnd: number }> {
    const result = await client.execute({
      sql: 'SELECT plan, balance, period_end_ms FROM account_credits WHERE account_id = ?',
      args: [ACCOUNT],
    });
    const r = result.rows[0];
    return { plan: String(r?.plan), balance: Number(r?.balance), periodEnd: Number(r?.period_end_ms) };
  }

  async function ledger(): Promise<{ type: string; credits: number; after: number }[]> {
    const result = await client.execute({
      sql: 'SELECT type, credits, balance_after FROM credit_ledger WHERE account_id = ? ORDER BY created_at_ms, id',
      args: [ACCOUNT],
    });
    return result.rows.map((r) => ({ type: String(r.type), credits: Number(r.credits), after: Number(r.balance_after) }));
  }

  /** RevenueCat's view: both entitlements, one period end. */
  function withRevenueCat(periodEndMs: number, plans: PlanId[]): BillingService {
    const expires = new Date(periodEndMs).toISOString();
    return createBillingService({
      client,
      now: () => nowMs,
      revenueCatApiKey: 'sk_test',
      fetchImpl: (async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          subscriber: { entitlements: Object.fromEntries(plans.map((plan) => [plan, { expires_date: expires }])) },
        }),
      })) as unknown as typeof fetch,
    });
  }

  it('adds its share of the month when the app asks fresh, and the billing date stays', async () => {
    const periodEnd = await granted('maester', 10);
    const probed = withRevenueCat(periodEnd, ['maester', 'grand_maester']);

    const balance = await probed.readEntitlement(ACCOUNT, { fresh: true });

    expect(balance.plan).toBe('grand_maester');
    expect(balance.balance).toBe(MAESTER.monthlyCredits + 2_500);
    expect(new Date(balance.periodEndsAt ?? '').getTime()).toBe(periodEnd);
    expect(await ledger()).toEqual([
      { type: 'MONTHLY_GRANT', credits: MAESTER.monthlyCredits, after: MAESTER.monthlyCredits },
      { type: 'UPGRADE_GRANT', credits: 2_500, after: MAESTER.monthlyCredits + 2_500 },
    ]);
  });

  it('adds it once, however often it is asked', async () => {
    const periodEnd = await granted('maester', 10);
    const probed = withRevenueCat(periodEnd, ['maester', 'grand_maester']);

    await probed.readEntitlement(ACCOUNT, { fresh: true });
    await probed.readEntitlement(ACCOUNT, { fresh: true });
    await Promise.all([
      probed.readEntitlement(ACCOUNT, { fresh: true }),
      probed.readEntitlement(ACCOUNT, { fresh: true }),
    ]);

    expect((await row()).balance).toBe(MAESTER.monthlyCredits + 2_500);
    expect((await ledger()).filter((entry) => entry.type === 'UPGRADE_GRANT')).toHaveLength(1);
  });

  it('keeps what was already spent: the neurons are added to the balance, not set', async () => {
    const periodEnd = await granted('maester', 10);
    await client.execute({ sql: 'UPDATE account_credits SET balance = 100 WHERE account_id = ?', args: [ACCOUNT] });
    await client.execute({
      sql: `INSERT INTO credit_ledger (id, account_id, type, credits, balance_after, created_at_ms)
            VALUES ('spent', ?, 'AI_USAGE', ?, 100, ?)`,
      args: [ACCOUNT, -(MAESTER.monthlyCredits - 100), NOW],
    });

    await withRevenueCat(periodEnd, ['maester', 'grand_maester']).readEntitlement(ACCOUNT, { fresh: true });

    expect((await row()).balance).toBe(100 + 2_500);
    // The ledger still adds up to the balance.
    expect((await billing.reconcileBalance(ACCOUNT)).adjusted).toBe(0);
  });

  it('shares by the month it is given', async () => {
    const periodEnd = NOW + 3 * 60_000;
    await billing.grantMonthly({ accountId: ACCOUNT, plan: 'maester', periodEndMs: periodEnd });
    const shortMonth = createBillingService({
      client,
      now: () => nowMs,
      monthMs: 5 * 60_000,
      revenueCatApiKey: 'sk_test',
      fetchImpl: (async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          subscriber: {
            entitlements: {
              maester: { expires_date: new Date(periodEnd).toISOString() },
              grand_maester: { expires_date: new Date(periodEnd).toISOString() },
            },
          },
        }),
      })) as unknown as typeof fetch,
    });

    await shortMonth.readEntitlement(ACCOUNT, { fresh: true });

    expect((await row()).balance).toBe(MAESTER.monthlyCredits + 4_500);
  });

  it('adds nothing for the last moments of a period, but still moves the plan', async () => {
    const periodEnd = NOW + 1_000;
    await billing.grantMonthly({ accountId: ACCOUNT, plan: 'maester', periodEndMs: periodEnd });

    await withRevenueCat(periodEnd, ['maester', 'grand_maester']).readEntitlement(ACCOUNT, { fresh: true });

    expect(await row()).toMatchObject({ plan: 'grand_maester', balance: MAESTER.monthlyCredits });
    expect((await ledger()).map((entry) => entry.type)).toEqual(['MONTHLY_GRANT']);
  });

  it('adds each step of two upgrades in one period', async () => {
    const periodEnd = await granted('maester', 30);
    await withRevenueCat(periodEnd, ['maester', 'grand_maester']).readEntitlement(ACCOUNT, { fresh: true });
    await withRevenueCat(periodEnd, ['maester', 'grand_maester', 'archmaester']).readEntitlement(ACCOUNT, { fresh: true });

    expect((await row()).plan).toBe('archmaester');
    // A full month left both times: the whole difference, in two steps, which
    // is exactly what the biggest plan gives for the month.
    expect((await row()).balance).toBe(ARCH.monthlyCredits);
    expect((await ledger()).filter((entry) => entry.type === 'UPGRADE_GRANT')).toHaveLength(2);
  });

  it('adds nothing when a plan is not bigger, and keeps the plan it has', async () => {
    const periodEnd = await granted('grand_maester', 10);

    const outcome = await billing.grantMonthly({ accountId: ACCOUNT, plan: 'maester', periodEndMs: periodEnd });

    expect(outcome.granted).toBe(false);
    expect(await row()).toMatchObject({ plan: 'grand_maester', balance: GRAND.monthlyCredits });
    expect(await ledger()).toHaveLength(1);
  });

  describe('told by the webhook', () => {
    const event = (type: string, plan: PlanId, periodEndMs: number): Record<string, unknown> => ({
      id: `evt-${type}`,
      app_user_id: SUB,
      type,
      entitlement_id: plan,
      expiration_at_ms: periodEndMs,
    });

    it.each(['INITIAL_PURCHASE', 'PRODUCT_CHANGE'])('adds its share on a %s for the same period', async (type) => {
      const periodEnd = await granted('maester', 10);

      const outcome = await routeRevenueCatEvent(event(type, 'grand_maester', periodEnd), billing);

      expect(outcome.action).toBe('granted');
      expect(await row()).toMatchObject({ plan: 'grand_maester', balance: MAESTER.monthlyCredits + 2_500 });
    });

    it('adds it once when the event is redelivered, or when the app has already asked', async () => {
      const periodEnd = await granted('maester', 10);
      const purchase = event('INITIAL_PURCHASE', 'grand_maester', periodEnd);

      await routeRevenueCatEvent(purchase, billing);
      await routeRevenueCatEvent(purchase, billing);
      await withRevenueCat(periodEnd, ['maester', 'grand_maester']).readEntitlement(ACCOUNT, { fresh: true });

      expect((await row()).balance).toBe(MAESTER.monthlyCredits + 2_500);
      expect((await ledger()).filter((entry) => entry.type === 'UPGRADE_GRANT')).toHaveLength(1);
    });

    it('ignores a stale redelivery naming the smaller plan after the upgrade', async () => {
      const periodEnd = await granted('maester', 10);
      await routeRevenueCatEvent(event('INITIAL_PURCHASE', 'grand_maester', periodEnd), billing);

      await routeRevenueCatEvent({ ...event('INITIAL_PURCHASE', 'maester', periodEnd), id: 'evt-old' }, billing);

      expect(await row()).toMatchObject({ plan: 'grand_maester', balance: MAESTER.monthlyCredits + 2_500 });
    });

    it('still grants a whole month for a new period, as an App Store upgrade does', async () => {
      await granted('maester', 10);

      await routeRevenueCatEvent(event('INITIAL_PURCHASE', 'grand_maester', NOW + 30 * DAY_MS), billing);

      expect((await ledger()).map((entry) => entry.type)).toEqual(['MONTHLY_GRANT', 'MONTHLY_GRANT']);
      expect((await row()).plan).toBe('grand_maester');
    });
  });
});
