/**
 * The credit ledger: what an account holds, holds in reserve, and has spent.
 *
 * Two tables and a rule. `credit_ledger` is the truth - every credit that
 * enters or leaves an account is a row in it, and `reconcileBalance` can
 * rebuild any balance from nothing else. `account_credits` is the cache the
 * hot path reads, because summing the ledger on every turn would put the
 * whole history in front of every reply. The rule is that every mutation
 * writes the ledger, and a cache that disagrees with the ledger is wrong by
 * definition; the crash windows below are the reason the rule matters.
 *
 * ## Why single statements
 *
 * Every operation here is one atomic SQL statement wherever a decision is
 * being made, never a read-then-write in application code. The reasoning is
 * the same one `reserveUsageEvent` records: two concurrent requests must not
 * both observe the same balance and both act on it. That was probed rather
 * than assumed on this stack - libsql throws SQLITE_BUSY on concurrent
 * explicit transactions rather than waiting on them (eleven of twelve failed
 * under load), so `db.transaction()` is not usable here, while concurrent
 * single statements serialize perfectly. The trade is a small window between
 * the statements of one logical operation, and every window below closes in
 * the conservative direction:
 *
 *  - a hold taken without a stamp understates what the reader may spend
 *    (a reconcile heals it);
 *  - a settle recorded on the event without a debit undercharges the house,
 *    and the ledger row that would have recorded it is simply missing, so
 *    reconcile agrees with what the reader was actually charged;
 *  - the reverse - charging twice - is made impossible by the event row's
 *    status transition, which exactly one caller can win.
 *
 * ## The single-winner gate
 *
 * `usage_events.status` is only ever moved from `'started'` by one conditional
 * UPDATE, and that statement RETURNs what the next step needs (the account the
 * event belongs to, the hold stamped on it). Whoever's statement touches the
 * row first commits the outcome - settled or released - and every other
 * contender sees zero rows and stops. That is what makes a retried settle, a
 * release racing the sweep, or a late arrival after a crash unable to move
 * money twice.
 *
 * ## Libsql quirks this module leans on
 *
 * On an UPDATE with RETURNING, libsql reports `rowsAffected` as 0 even when
 * rows come back - so statements that RETURN are checked by `rows.length`,
 * and statements that do not RETURN are checked by `rowsAffected`. Both are
 * load-bearing; changing either one silently breaks the gate.
 */
import type { Client, InStatement } from '@libsql/client';

import {
    CREDIT_PLANS,
    NO_PLAN_BALANCE,
    applyMonthlyGrant,
    planForEntitlement,
    planRank,
    spendBucket,
    type CreditBalance,
    type CreditSource,
    type InsiderDuration,
    type PeriodSpend,
    type PlanId,
} from 'samwell-shared';

import {
  createInsiderTerms,
  type InsiderInvite,
  type InsiderInviteRecord,
  type InsiderRedeemResult,
} from './billing-insider.js';
import { isUpgrade, upgradeCredits, upgradeGrantId } from './billing-upgrade.js';
import { db, DELETED_ACCOUNT } from './db.js';

/**
 * How long a reservation may sit on a `'started'` event before the sweep
 * releases it. A turn has no time limit, so a longer one that is still going is
 * passed over (`isRunning`). Only the server enforces this, so it lives here
 * rather than in samwell-shared.
 */
export const STALE_RESERVATION_MS = 15 * 60_000;

/**
 * The same, for a podcast transcript. Its hold is meant to outlive a turn's:
 * the job runs for minutes and the transcript then waits up to a day for the
 * phone to collect it, which is when it settles (`transcribe-worker.ts`). The
 * job sweep releases an uncollected one at 24 hours; this is the backstop for
 * a hold whose job row is gone.
 */
export const TRANSCRIPT_RESERVATION_MS = 26 * 3_600_000;

/** How long `readEntitlement` trusts its own answer before looking again. */
export const ENTITLEMENT_CACHE_TTL_MS = 60_000;

const REVENUECAT_API = 'https://api.revenuecat.com/v1/subscribers';
const ACCOUNT_PREFIX = 'account:';
const GUEST_PREFIX = 'guest:';
/** The id the RevenueCat SDK gives an install before anybody logs in. */
const ANONYMOUS_PREFIX = '$RCAnonymousID:';

export interface BillingOptions {
  /** Injectable so tests can run against a throwaway database. */
  client: Client;
  /** Injectable clock. */
  now?: () => number;
  /** Injectable for the RevenueCat REST reconcile in tests. */
  fetchImpl?: typeof fetch;
  /** Defaults to `REVENUECAT_SECRET_API_KEY`, read per call, not at import. */
  revenueCatApiKey?: string;
  cacheTtlMs?: number;
}

// -- Results -----------------------------------------------------------------

export type ReserveResult =
  | { allowed: true }
  | { allowed: false; reason: 'no_subscription' }
  | {
      allowed: false;
      reason: 'insufficient_credits';
      available: number;
      required: number;
    };

export type SettleResult = { settled: true; balance: number } | { settled: false };

export interface SettleUsage {
  promptTokens?: number | null;
  /** Of `promptTokens`, how many the provider served from cache. */
  cachedPromptTokens?: number | null;
  completionTokens?: number | null;
  totalTokens?: number | null;
  costUsd?: number | null;
}

export interface PriceSnapshot {
  inputPricePerMillion: number | null;
  outputPricePerMillion: number | null;
}

export interface GrantResult {
  granted: boolean;
  balance: number;
}

export interface ReconcileResult {
  balance: number;
  adjusted: number;
}

export type EntitlementSyncResult =
  | { status: 'active'; plan: PlanId }
  | { status: 'inactive' }
  | { status: 'unavailable' };

export interface BillingService {
  /**
   * `fresh` asks RevenueCat before answering, whatever the row or the cache
   * says. For a read the app makes because the store has just told it
   * something; see `GET /billing/me`.
   */
  readEntitlement(accountId: string, options?: { fresh?: boolean }): Promise<CreditBalance>;
  /** What this period's Neurons have gone on so far. */
  readPeriodSpend(accountId: string): Promise<PeriodSpend>;
  /** Bypasses the cache and replaces the effective plan from RevenueCat's complete customer state. */
  syncEntitlement(
    accountId: string,
    options?: { clearIfInactive?: boolean },
  ): Promise<EntitlementSyncResult>;
  grantMonthly(args: {
    accountId: string;
    plan: PlanId;
    /** Null for an entitlement that does not expire. */
    periodEndMs: number | null;
    periodStartMs?: number;
    /** Dedupe anchor; defaults to the period end. */
    idempotencyKey?: string;
    source?: CreditSource;
    description?: string;
  }): Promise<GrantResult>;
  /**
   * The ledger a RevenueCat app user id belongs to, or null for an id that
   * is never one (the SDK's anonymous ids); see the implementation.
   */
  ledgerKeyFor(appUserId: string): Promise<string | null>;
  /** Clears the plan, keeps the balance for the record. */
  clearPlan(accountId: string): Promise<void>;
  /** A subscription RevenueCat moved between ids; see the implementation. */
  transferPlan(args: {
    eventId?: string | null;
    fromAccountIds: string[];
    toAccountId: string;
  }): Promise<{ action: 'moved'; credits: number } | { action: 'synced' } | { action: 'unchanged' }>;
  /** Moves a guest's plan onto the account they have just made. */
  linkGuest(args: {
    guestId: string;
    accountId: string;
  }): Promise<
    | { linked: true; balance: CreditBalance }
    | { linked: false; reason: 'account_has_plan' | 'guest_linked_elsewhere' }
  >;
  /**
   * Fresh available credits, read straight from the row.
   *
   * `readEntitlement` caches; this deliberately does not. Anything deciding
   * whether a turn may proceed is a money decision, and a sixty-second-old
   * answer is not good enough to spend against.
   */
  peekCredits(accountId: string): Promise<{ plan: PlanId | null; available: number } | null>;
  reserveCredits(args: {
    accountId: string;
    /** The `'started'` usage event this hold belongs to. Must exist. */
    usageEventId: string;
    credits: number;
  }): Promise<ReserveResult>;
  settleCredits(args: {
    usageEventId: string;
    /**
     * The real cost, in credits. Never the estimate. More than the balance
     * holds takes it to zero and no lower.
     */
    actualCredits: number;
    /** The model that served the turn, where it was not known when the event opened. */
    modelId?: string;
    usage?: SettleUsage;
    priceSnapshot?: PriceSnapshot;
    description?: string;
    /**
     * Leave the ledger alone when nothing was debited.
     *
     * For read-aloud, which settles once a sentence and debits whole credits
     * only when a running remainder crosses one (`tts-billing.ts`). A row of
     * zero for every sentence would bury a chapter's real debits under
     * hundreds of rows that say nothing moved. Chat keeps its row either way.
     */
    omitZeroLedgerRow?: boolean;
  }): Promise<SettleResult>;
  releaseReservation(args: { usageEventId: string; error?: string }): Promise<boolean>;
  sweepStaleReservations(isRunning?: (usageEventId: string) => boolean): Promise<number>;
  reconcileBalance(accountId: string): Promise<ReconcileResult>;
  issueInsiderInvite(args: {
    plan: PlanId;
    duration: InsiderDuration;
    note?: string;
  }): Promise<InsiderInvite>;
  /** Every code, newest first, with who redeemed it. */
  listInsiderInvites(limit: number): Promise<InsiderInviteRecord[]>;
  redeemInsiderInvite(args: { accountId: string; code: string }): Promise<InsiderRedeemResult>;
  /** Regrants the accounts on insider terms whose period has ended. */
  sweepInsiderRegrants(): Promise<number>;
  /** Recent ledger rows, newest first, for the history sheet. */
  readLedger(
    accountId: string,
    limit: number,
  ): Promise<
    {
      id: string;
      type: string;
      credits: number;
      balanceAfter: number;
      modelId: string | null;
      requestId: string | null;
      description: string | null;
      createdAt: string;
    }[]
  >;
}

/**
 * Whether two period ends are one billing period, however each was reported.
 *
 * A webhook's `expiration_at_ms` carries milliseconds and Play's expiries
 * nearly always have some; the REST API's `expires_date` is an ISO string to
 * the second. Compared exactly, one period reported both ways read as two,
 * and was granted twice. A minute is far inside the weeks between renewals.
 */
const SAME_PERIOD_TOLERANCE_MS = 60_000;

/**
 * The longest a RevenueCat outage grant runs.
 *
 * When RevenueCat cannot validate a purchase with the store it grants the
 * entitlement for at most 24 hours, then sends INITIAL_PURCHASE once the
 * store answers, or EXPIRATION if the purchase does not hold up. Read from
 * the entitlement's own dates, purchase to expiry, because the webhook for it
 * names no entitlement at all. An hour over, for clock skew; a real period is
 * weeks.
 */
const TEMPORARY_GRANT_MAX_MS = 25 * 60 * 60 * 1000;

function samePeriod(a: number | null, b: number | null): boolean {
  if (a === b) return true;
  return a != null && b != null && Math.abs(a - b) <= SAME_PERIOD_TOLERANCE_MS;
}

type LinkResult =
  | { linked: true; balance: CreditBalance }
  | { linked: false; reason: 'account_has_plan' | 'guest_linked_elsewhere' };

export function createBillingService(options: BillingOptions): BillingService {
  const client = options.client;
  const now = options.now ?? (() => Date.now());
  const doFetch = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const cacheTtlMs = options.cacheTtlMs ?? ENTITLEMENT_CACHE_TTL_MS;

  /*
   * Only answers that carry a plan are cached, and only briefly. A cached
   * "no plan" would outlive the webhook that just granted one: the app polls
   * `/billing/me` right after a purchase, and a negative cached for the TTL
   * would answer every poll in the window with the pre-purchase truth. The
   * cache's real job is keeping the REST reconcile off the hot path, and a
   * reader without a plan has nothing to reconcile.
   */
  const cache = new Map<string, { expiresAtMs: number; balance: CreditBalance }>();

  function invalidate(accountId: string): void {
    cache.delete(accountId);
  }

  function readAccountRow(accountId: string): Promise<{
    plan: PlanId | null;
    source: 'subscription' | 'insider' | null;
    balance: number;
    reserved: number;
    periodEndMs: number | null;
  } | null> {
    return client
      .execute({
        sql: 'SELECT plan, source, balance, reserved, period_end_ms FROM account_credits WHERE account_id = ?',
        args: [accountId],
      })
      .then((result) => {
        const row = result.rows[0];
        if (!row) return null;
        const plan = row.plan == null ? null : (String(row.plan) as PlanId);
        const source =
          row.source == null ? null : (String(row.source) as 'subscription' | 'insider');
        return {
          plan,
          source,
          balance: Number(row.balance ?? 0),
          reserved: Number(row.reserved ?? 0),
          periodEndMs: row.period_end_ms == null ? null : Number(row.period_end_ms),
        };
      });
  }

  function toCreditBalance(
    row: NonNullable<Awaited<ReturnType<typeof readAccountRow>>>,
    /** Where an insider plan stops for good. Only an insider row has one. */
    termEndMs: number | null = null,
  ): CreditBalance {
    const plan = row.plan && row.plan in CREDIT_PLANS ? row.plan : null;
    return {
      plan,
      source: plan ? row.source : null,
      balance: row.balance,
      reserved: row.reserved,
      /*
       * Clamped for display, and zero when there is no plan: a lapsed
       * subscription leaves a balance on the row that the reserve gate will
       * not sell against, and showing it as available would invite the reader
       * to start a message the server is about to refuse. The gate uses the
       * raw difference, so nothing spendable is decided here.
       */
      available: plan ? Math.max(0, row.balance - row.reserved) : 0,
      grant: plan ? CREDIT_PLANS[plan].monthlyCredits : 0,
      periodEndsAt: row.periodEndMs == null ? null : new Date(row.periodEndMs).toISOString(),
      termEndsAt:
        plan && row.source === 'insider' && termEndMs != null
          ? new Date(termEndMs).toISOString()
          : null,
    };
  }

  async function insertLedgerRow(row: {
    id: string;
    accountId: string;
    type: string;
    credits: number;
    balanceAfter: number;
    modelId?: string | null;
    requestId?: string | null;
    description?: string | null;
    atMs: number;
  }): Promise<void> {
    await client.execute({
      sql: `INSERT INTO credit_ledger (
          id, account_id, type, credits, balance_after, model_id, request_id, description, created_at_ms
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        row.id,
        row.accountId,
        row.type,
        row.credits,
        row.balanceAfter,
        row.modelId ?? null,
        row.requestId ?? null,
        row.description ?? null,
        row.atMs,
      ],
    });
  }

  /** Releases a hold on the cache row, clamped so it can never go negative. */
  async function releaseHold(accountId: string, credits: number, atMs: number): Promise<void> {
    if (credits <= 0) return;
    await client.execute({
      sql: `UPDATE account_credits
            SET reserved = MAX(0, reserved - ?), updated_at_ms = ?
            WHERE account_id = ?`,
      args: [credits, atMs, accountId],
    });
  }

  // -- Entitlement -------------------------------------------------------------

  async function readEntitlement(
    accountId: string,
    readOptions: { fresh?: boolean } = {},
  ): Promise<CreditBalance> {
    const atMs = now();
    const fresh = readOptions.fresh === true;
    const cached = fresh ? undefined : cache.get(accountId);
    if (cached && cached.expiresAtMs > atMs) return cached.balance;

    let row = await readAccountRow(accountId);
    /*
     * An insider period that has ended is carried forward here, or the term
     * ended, before anything below looks at the row: nothing renews an
     * insider but us, and the hourly sweep alone would leave the answer up to
     * an hour behind in either direction.
     */
    if (row?.source === 'insider' && isStale(row, atMs)) {
      await insider.advanceTerm(accountId);
      row = await readAccountRow(accountId);
    }
    /*
     * Stale means the period has ended and no webhook has renewed the row
     * yet. The REST call is the safety net for exactly that: RevenueCat knows
     * whether the subscription renewed even when its webhook is late, so the
     * answer is written back through `grantMonthly` and the row stops being
     * stale. When the key is not configured, or the call fails, the row is
     * trusted as it stands - a paying reader is never logged out on a
     * transient blip, and a genuinely lapsed subscription is corrected by its
    * own EXPIRATION webhook. A successful full-customer response with no
    * active entitlement clears the plan; unavailable responses preserve it.
     *
     * A row with no plan is asked about too, exactly as no row at all is. It
     * is a reader who subscribed once and stopped, and if they subscribe
     * again this read is the only way to learn of it wherever the webhook is
     * late or never arrives (RevenueCat calls one server, so a preview deploy
     * hears nothing). Left out, they paid and stayed on the plan carousel.
     *
     * A fresh read asks whatever the row says, and asks once: a row that
     * holds a plan is otherwise trusted until its period ends, so a reader
     * who has just bought a higher plan would be answered with the lower one
     * until the webhook lands. It never clears a plan still inside its
     * period, which an ordinary read would not have questioned either.
     */
    const lapsed = !row || row.plan == null || isStale(row, atMs);
    if (lapsed || fresh) {
      await syncEntitlement(accountId, { clearIfInactive: lapsed });
      row = await readAccountRow(accountId);
    }

    // A copy, not the shared constant: a caller mutating the answer must not
    // be able to corrupt the shared object for everyone after them.
    const balance = row
      ? toCreditBalance(
          row,
          row.source === 'insider' ? await insider.readTermEndMs(accountId) : null,
        )
      : { ...NO_PLAN_BALANCE };
    if (balance.plan) {
      cache.set(accountId, { expiresAtMs: atMs + cacheTtlMs, balance });
    }
    return balance;
  }

  function isStale(
    row: { plan: string | null; periodEndMs: number | null },
    atMs: number,
  ): boolean {
    return row.plan != null && row.periodEndMs != null && row.periodEndMs < atMs;
  }

  /**
   * Ask RevenueCat what the account actually holds, and write it back.
   *
  * Returns the authoritative state, or unavailable when no safe decision can
  * be made. The subscriber id is the bare Logto subject - the app calls
  * `Purchases.logIn(sub)` - while the column stores the prefixed account id,
  * so the prefix comes off here and nowhere else.
   */
  /**
   * Which RevenueCat customers can hold this ledger's subscription.
   *
   * Normally one. For an account it is the bare Logto subject, because that
   * is the `app_user_id` the app calls `logIn` with; for a guest it is the
   * guest id itself, which is already its own `app_user_id`.
   *
   * The second case is the one that matters. RevenueCat does not move a
   * subscription from one identified id to another, so after a guest links to
   * an account, the ledger says `account:<sub>` while RevenueCat still knows
   * the subscription as `guest:<uuid>`. Asking only about the subject would
   * come back empty, and empty is read below as "cancelled" - which would
   * clear a paying reader's plan the first time the cache expired. So the
   * linked guest ids are asked about too.
   */
  async function revenueCatSubjectsFor(accountId: string): Promise<string[]> {
    if (!accountId.startsWith(ACCOUNT_PREFIX)) return [accountId];
    // A row the old TRANSFER handler made under an anonymous alias. Nobody
    // can sign in as it, so it is never reconciled into a grant of its own.
    if (accountId.startsWith(`${ACCOUNT_PREFIX}${ANONYMOUS_PREFIX}`)) return [];

    const subjects = [accountId.slice(ACCOUNT_PREFIX.length)];
    const linked = await client.execute({
      sql: 'SELECT guest_id FROM guest_identities WHERE linked_account_id = ?',
      args: [accountId],
    });
    for (const row of linked.rows) subjects.push(String(row.guest_id));
    return subjects;
  }

  async function syncEntitlement(
    accountId: string,
    syncOptions: { clearIfInactive?: boolean } = {},
  ): Promise<EntitlementSyncResult> {
    const atMs = now();
    const apiKey = options.revenueCatApiKey ?? process.env.REVENUECAT_SECRET_API_KEY;
    if (!apiKey) return { status: 'unavailable' };

    /*
     * A device that has joined an account has nothing of its own to sync: its
     * subscription is the account's now. Its last token is good for up to an
     * hour after the link, and asking RevenueCat for it here would grant the
     * same month a second time, to the device's id.
     */
    if (accountId.startsWith(GUEST_PREFIX) && (await ledgerKeyFor(accountId)) !== accountId) {
      return { status: 'unavailable' };
    }

    const subjects = await revenueCatSubjectsFor(accountId);
    try {
      // Active means no expiry (a lifetime grant) or an expiry in the future.
      // Of the active ones the best plan wins, for the same reason
      // `bestPlan` exists: an overlap must never read as the lesser tier.
      let best: {
        plan: PlanId;
        expiresAtMs: number | null;
        key: string;
        temporary: boolean;
      } | null = null;

      for (const subject of subjects) {
        const response = await doFetch(`${REVENUECAT_API}/${encodeURIComponent(subject)}`, {
          headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(5_000),
        });
        if (!response.ok) {
          console.error(
            `[Billing] RevenueCat reconcile for ${accountId} answered ${response.status}.`,
          );
          /*
           * One unanswered subject makes the whole answer unsafe, not partial.
           * Carrying on would let a failed read of the id that actually holds
           * the subscription look like "no entitlements anywhere" and clear a
           * paying reader's plan.
           */
          return { status: 'unavailable' };
        }
        const payload = (await response.json()) as {
          subscriber?: {
            entitlements?: Record<
              string,
              {
                expires_date?: string | null;
                purchase_date?: string | null;
                product_identifier?: string | null;
              }
            >;
          };
        };
        const entitlements = payload.subscriber?.entitlements ?? {};

        for (const [key, entitlement] of Object.entries(entitlements)) {
          const plan = planForEntitlement(key);
          if (!plan) continue;
          const expiresAtMs = entitlement.expires_date
            ? Date.parse(entitlement.expires_date)
            : null;
          if (expiresAtMs !== null && expiresAtMs <= atMs) continue;
          const purchasedAtMs = entitlement.purchase_date
            ? Date.parse(entitlement.purchase_date)
            : null;
          const temporary =
            expiresAtMs !== null &&
            purchasedAtMs !== null &&
            expiresAtMs - purchasedAtMs <= TEMPORARY_GRANT_MAX_MS;
          if (!best || planRank(plan) > planRank(best.plan)) {
            best = { plan, expiresAtMs, key, temporary };
          }
        }
      }
      const current = await readAccountRow(accountId);
      if (!best) {
        // Insider terms have their own local expiry and regrant lifecycle.
        // An empty store customer must not revoke one of those grants.
        if (syncOptions.clearIfInactive !== false && current?.source !== 'insider') {
          await voidTemporaryGrant(accountId, current);
          await clearPlan(accountId);
        }
        return { status: 'inactive' };
      }

      /*
       * Product changes can keep the same billing-period end. That is a plan
       * transition, not another monthly grant. It also heals a row that an
       * older EXPIRATION handler cleared while another entitlement remained.
       */
      if (current && samePeriod(current.periodEndMs, best.expiresAtMs)) {
        // A bigger plan bought on Google Play keeps the period, and is paid
        // for now, so it adds its share of the month now too.
        await grantUpgrade({ accountId, current, plan: best.plan, periodEndMs: best.expiresAtMs });
        await client.execute({
          sql: `UPDATE account_credits
                SET plan = ?, source = ?, period_end_ms = ?, updated_at_ms = ?
                WHERE account_id = ?`,
          args: [best.plan, 'subscription', best.expiresAtMs, atMs, accountId],
        });
        invalidate(accountId);
        return { status: 'active', plan: best.plan };
      }

      await grantMonthly({
        accountId,
        plan: best.plan,
        periodEndMs: best.expiresAtMs,
        idempotencyKey: `${best.temporary ? 'temporary:' : ''}period:${best.expiresAtMs ?? 'lifetime'}`,
        /*
         * Always a subscription, whatever the row said. Insider plans are
         * never told to RevenueCat (see `billing-insider.ts`), so an
         * entitlement found there is a purchase, and a purchase outranks a
         * code: left as `insider`, the next regrant would put a reader who
         * had just paid for a higher plan back on the code's one.
         */
        source: 'subscription',
        description: 'Reconciled from RevenueCat',
      });
      return { status: 'active', plan: best.plan };
    } catch (error) {
      console.error(`[Billing] RevenueCat reconcile failed for ${accountId}:`, error);
      return { status: 'unavailable' };
    }
  }

  // -- Grants ------------------------------------------------------------------

  /**
   * A bigger plan bought inside a period that has already been granted.
   *
   * Google Play keeps the billing date and charges the difference now, so the
   * period's end does not move and the monthly grant, keyed by it, has been
   * given: without this the reader pays and sees the same balance until the
   * next renewal. It adds the difference between the two plans' months for the
   * share of the month that is left, the same share the store charged (see
   * `billing-upgrade.ts`).
   *
   * One ledger row per change, by a deterministic id, so the webhook, a fresh
   * read and a redelivery can all report it and only the first adds anything.
   * Returns the neurons added. The caller moves the plan.
   */
  async function grantUpgrade(args: {
    accountId: string;
    current: NonNullable<Awaited<ReturnType<typeof readAccountRow>>>;
    plan: PlanId;
    periodEndMs: number | null;
  }): Promise<number> {
    const { accountId, current, plan, periodEndMs } = args;
    const from = current.plan;
    // An insider's plan is a code's term, not a store period.
    if (from == null || periodEndMs == null || current.source === 'insider' || !isUpgrade(from, plan)) return 0;

    const atMs = now();
    const credits = upgradeCredits(CREDIT_PLANS[from], CREDIT_PLANS[plan], periodEndMs - atMs);
    if (credits <= 0) return 0;

    const inserted = await client.execute({
      sql: `INSERT INTO credit_ledger (
          id, account_id, type, credits, balance_after, description, created_at_ms
        )
        VALUES (?, ?, 'UPGRADE_GRANT', ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING`,
      args: [
        upgradeGrantId(accountId, periodEndMs, from, plan),
        accountId,
        credits,
        current.balance + credits,
        `Upgrade, ${CREDIT_PLANS[from].label} to ${CREDIT_PLANS[plan].label}`,
        atMs,
      ],
    });
    if (inserted.rowsAffected === 0) {
      // Given already; if the first attempt crashed before the balance moved,
      // this is the repair, as for a monthly grant.
      await reconcileBalance(accountId);
      return 0;
    }
    await client.execute({
      sql: 'UPDATE account_credits SET balance = balance + ?, updated_at_ms = ? WHERE account_id = ?',
      args: [credits, atMs, accountId],
    });
    invalidate(accountId);
    return credits;
  }

  async function grantMonthly(args: {
    accountId: string;
    plan: PlanId;
    periodEndMs: number | null;
    periodStartMs?: number;
    idempotencyKey?: string;
    source?: CreditSource;
    description?: string;
  }): Promise<GrantResult> {
    const plan = CREDIT_PLANS[args.plan];
    const source = args.source ?? 'subscription';
    const atMs = now();
    const key = args.idempotencyKey ?? `period:${args.periodEndMs ?? 'lifetime'}`;
    const grantId = `grant:${args.accountId}:${key}`;

    const current = await readAccountRow(args.accountId);

    /*
     * The row already holds this store period, so it has been granted, even
     * if not under this id: reported by the webhook to the millisecond and by
     * the REST API to the second, or granted to a guest before it linked to
     * this account (the grant row keeps the guest's id in it). Nothing
     * changes here, not even the plan: a stale redelivery could name the
     * plan before an upgrade, and a real same-period plan change is learned
     * by `syncEntitlement`, which reads the current state.
     *
     * Store periods only. Insider keys carry their own month and are left to
     * the id below.
     */
    if (
      key.startsWith('period:') &&
      current?.plan != null &&
      current.source !== 'insider' &&
      samePeriod(current.periodEndMs, args.periodEndMs)
    ) {
      // Only a bigger plan is news here: it is paid for now, so it adds its
      // share of the month now (see `grantUpgrade`). Anything else is a
      // redelivery.
      if (isUpgrade(current.plan, args.plan)) {
        const added = await grantUpgrade({
          accountId: args.accountId,
          current,
          plan: args.plan,
          periodEndMs: args.periodEndMs,
        });
        await client.execute({
          sql: 'UPDATE account_credits SET plan = ?, updated_at_ms = ? WHERE account_id = ?',
          args: [args.plan, atMs, args.accountId],
        });
        invalidate(args.accountId);
        return { granted: added > 0, balance: current.balance + added };
      }
      return { granted: false, balance: current.balance };
    }

    /*
     * The row is on an outage grant, and this is the real period it stood in
     * for. The month was granted with the outage grant, so this confirms it:
     * the period and plan move on, and no second month is added.
     */
    if (
      key.startsWith('period:') &&
      current?.plan != null &&
      current.source !== 'insider' &&
      (await temporaryGrantCredits(args.accountId, current.periodEndMs)) != null
    ) {
      await client.execute({
        sql: `UPDATE account_credits
              SET plan = ?, source = ?, period_end_ms = ?, updated_at_ms = ?
              WHERE account_id = ?`,
        args: [args.plan, source, args.periodEndMs, atMs, args.accountId],
      });
      invalidate(args.accountId);
      return { granted: false, balance: current.balance };
    }

    const applied = applyMonthlyGrant(current?.balance ?? 0, plan);

    /*
     * The deterministic id is the whole idempotency story: a webhook
     * redelivered, a reconcile run twice, or an insider regrant racing its
     * predecessor all land on the same row id, and the conflict is the signal
     * to stop. Nothing about the balance is touched on this path, so a
     * duplicate event cannot double-grant.
     */
    const inserted = await client.execute({
      sql: `INSERT INTO credit_ledger (
          id, account_id, type, credits, balance_after, description, created_at_ms
        )
        VALUES (?, ?, 'MONTHLY_GRANT', ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING`,
      args: [
        grantId,
        args.accountId,
        plan.monthlyCredits,
        applied.balance,
        args.description ?? `Monthly grant, ${plan.label}`,
        atMs,
      ],
    });
    if (inserted.rowsAffected === 0) {
      /*
       * Already granted for this period. The cache may still disagree with
       * the ledger if the first attempt crashed between writing the grant row
       * and updating the cache - the redelivery is the one caller guaranteed
       * to come back, so it does the repair rather than merely reporting.
       */
      const healed = await reconcileBalance(args.accountId);
      return { granted: false, balance: healed.balance };
    }

    if (applied.expired > 0) {
      /*
       * Written off before the grant reads, so the ledger reads as one story:
       * the carry-over was trimmed, then the new month landed. Both rows
       * carry `balance_after`, so the arithmetic is checkable either way.
       */
      await insertLedgerRow({
        id: `expire:${args.accountId}:${key}`,
        accountId: args.accountId,
        type: 'EXPIRATION',
        credits: -applied.expired,
        balanceAfter: applied.balance - plan.monthlyCredits,
        description: `Rollover above the ${plan.rolloverCap.toLocaleString('en-US')} credit cap written off`,
        atMs,
      });
    }

    /*
     * `reserved` is deliberately not in this upsert: a hold belongs to a turn
     * that may still be in flight, and a renewal landing mid-turn must not
     * drop it. The reserve gate tolerates a reservation larger than the new
     * balance - it simply refuses new turns until the settle comes home.
     */
    await client.execute({
      sql: `INSERT INTO account_credits (
          account_id, plan, source, balance, reserved, period_start_ms, period_end_ms, updated_at_ms
        )
        VALUES (?, ?, ?, ?, 0, ?, ?, ?)
        ON CONFLICT(account_id) DO UPDATE SET
          plan = excluded.plan,
          source = excluded.source,
          balance = excluded.balance,
          period_start_ms = excluded.period_start_ms,
          period_end_ms = excluded.period_end_ms,
          updated_at_ms = excluded.updated_at_ms`,
      args: [
        args.accountId,
        args.plan,
        source,
        applied.balance,
        args.periodStartMs ?? atMs,
        args.periodEndMs,
        atMs,
      ],
    });
    invalidate(args.accountId);
    return { granted: true, balance: applied.balance };
  }

  /**
   * What an outage grant for this period gave, or null if the period was not
   * one.
   *
   * By the ledger row's id rather than by account id in it: a guest that
   * linked keeps its grant rows, under ids that still name the guest.
   */
  async function temporaryGrantCredits(
    accountId: string,
    periodEndMs: number | null,
  ): Promise<number | null> {
    if (periodEndMs == null) return null;
    const result = await client.execute({
      sql: `SELECT credits FROM credit_ledger
            WHERE account_id = ? AND type = 'MONTHLY_GRANT' AND id LIKE ?`,
      args: [accountId, `grant:%:temporary:period:${periodEndMs}`],
    });
    const row = result.rows[0];
    return row ? Number(row.credits) : null;
  }

  /**
   * An outage grant whose purchase did not hold up is undone, as if it had
   * never been granted: the whole grant comes back off the balance, so
   * anything spent during the outage is paid from credits the reader already
   * had. Never below zero - a reader who spent more than they had keeps that,
   * rather than starting in debt.
   */
  async function voidTemporaryGrant(
    accountId: string,
    current: Awaited<ReturnType<typeof readAccountRow>>,
  ): Promise<void> {
    if (!current?.plan) return;
    const granted = await temporaryGrantCredits(accountId, current.periodEndMs);
    if (granted == null) return;
    const written = Math.min(granted, Math.max(0, current.balance));
    if (written === 0) return;
    const atMs = now();
    // The ledger row first, and the balance only if it landed: a second
    // EXPIRATION finds the row and takes nothing. A crash between the two is
    // healed by `reconcileBalance`, as for a grant.
    const inserted = await client.execute({
      sql: `INSERT INTO credit_ledger (
              id, account_id, type, credits, balance_after, description, created_at_ms
            )
            VALUES (?, ?, 'EXPIRATION', ?, ?, ?, ?)
            ON CONFLICT(id) DO NOTHING`,
      args: [
        `temporary-void:${accountId}:${current.periodEndMs}`,
        accountId,
        -written,
        current.balance - written,
        'Outage grant withdrawn: the store did not confirm the purchase',
        atMs,
      ],
    });
    if (inserted.rowsAffected === 0) return;
    await client.execute({
      sql: 'UPDATE account_credits SET balance = balance - ?, updated_at_ms = ? WHERE account_id = ?',
      args: [written, atMs, accountId],
    });
    invalidate(accountId);
  }

  async function clearPlan(accountId: string): Promise<void> {
    /*
     * No ledger row, because nothing moved: the balance stays for the record
     * exactly as the plan describes, and a zero-credit row describing "the
     * plan ended" is audit noise, not money.
     */
    await client.execute({
      sql: `UPDATE account_credits
            SET plan = NULL, source = NULL, updated_at_ms = ?
            WHERE account_id = ?`,
      args: [now(), accountId],
    });
    invalidate(accountId);
  }

  /**
   * A subscription RevenueCat moved from one id to another.
   *
   * A period is paid for once and granted once, to whoever held it. When the
   * sender has a store plan here, its row moves with the subscription: the
   * plan, the period and what is left of the balance. Granting the receiver
   * instead was how signing out, tapping Buy (which the store answers with a
   * restore onto a new guest) and signing back in minted a month of credits
   * every round.
   *
   * The event names ids and nothing else - no entitlement, no expiry - so the
   * plan and period come from the sender's row. A sender with no store plan
   * here (an anonymous RevenueCat id, a guest whose purchase never reached
   * us) has nothing to move, and the receiver is reconciled from RevenueCat
   * instead, which grants what it is owed.
   *
   * The receiver may have been granted this same period already: the app
   * reads its balance right after the restore, a new id with no row is
   * reconciled on that read, and the webhook can land after it. That grant
   * was for the period being moved, so it is withdrawn rather than stacked.
   *
   * Idempotent: keyed on the event, checked first, because after the first
   * delivery the sender has no plan left to move.
   */
  async function transferPlan(args: {
    eventId?: string | null;
    fromAccountIds: string[];
    toAccountId: string;
  }): Promise<{ action: 'moved'; credits: number } | { action: 'synced' } | { action: 'unchanged' }> {
    // A guest already linked resolves to its account, so RevenueCat moving a
    // subscription from the guest to that account is a move to itself.
    const senders = [...new Set(args.fromAccountIds)].filter((id) => id !== args.toAccountId);
    if (senders.length === 0) return { action: 'unchanged' };

    const inId = `transfer:${args.eventId ?? senders.join(',')}:${args.toAccountId}`;
    const done = await client.execute({
      sql: 'SELECT 1 FROM credit_ledger WHERE id = ?',
      args: [inId],
    });
    if (done.rows.length > 0) return { action: 'unchanged' };

    const rows = await Promise.all(senders.map(async (id) => ({ id, row: await readAccountRow(id) })));
    const paying = rows.flatMap(({ id, row }) =>
      row != null && row.plan != null && row.source !== 'insider' ? [{ id, row, plan: row.plan }] : [],
    );

    if (paying.length === 0) {
      await syncEntitlement(args.toAccountId);
      return { action: 'synced' };
    }

    const atMs = now();
    const best = paying.reduce((a, b) => (planRank(b.plan) > planRank(a.plan) ? b : a));
    const moved = paying.reduce((sum, { row }) => sum + row.balance, 0);
    const receiver = await readAccountRow(args.toAccountId);
    const duplicate = await duplicateGrant(args.toAccountId, receiver, best.row.periodEndMs);
    const receiverBefore = receiver?.balance ?? 0;
    const balanceAfter = Math.max(0, receiverBefore - duplicate) + moved;

    const statements: InStatement[] = paying.flatMap(({ id, row }) => [
      {
        sql: `UPDATE account_credits
              SET plan = NULL, source = NULL, balance = 0, updated_at_ms = ?
              WHERE account_id = ?`,
        args: [atMs, id],
      },
      {
        sql: `INSERT INTO credit_ledger (
                id, account_id, type, credits, balance_after, description, created_at_ms
              )
              VALUES (?, ?, 'TRANSFER_OUT', ?, 0, ?, ?)
              ON CONFLICT(id) DO NOTHING`,
        args: [`${inId}:out:${id}`, id, -row.balance, 'Plan moved with its subscription', atMs],
      },
    ]);
    statements.push(
      {
        // `reserved` untouched, as in `grantMonthly`: a hold belongs to a
        // turn that may still be in flight.
        sql: `INSERT INTO account_credits (
                account_id, plan, source, balance, reserved, period_start_ms, period_end_ms, updated_at_ms
              )
              VALUES (?, ?, 'subscription', ?, 0, ?, ?, ?)
              ON CONFLICT(account_id) DO UPDATE SET
                plan = excluded.plan,
                source = excluded.source,
                balance = excluded.balance,
                period_end_ms = excluded.period_end_ms,
                updated_at_ms = excluded.updated_at_ms`,
        args: [args.toAccountId, best.plan, balanceAfter, atMs, best.row.periodEndMs, atMs],
      },
      {
        sql: `INSERT INTO credit_ledger (
                id, account_id, type, credits, balance_after, description, created_at_ms
              )
              VALUES (?, ?, 'TRANSFER_IN', ?, ?, ?, ?)`,
        args: [
          inId,
          args.toAccountId,
          balanceAfter - receiverBefore,
          balanceAfter,
          duplicate > 0
            ? 'Plan arrived with its subscription, replacing a grant for the same period'
            : 'Plan arrived with its subscription',
          atMs,
        ],
      },
    );
    await client.batch(statements, 'write');
    for (const { id } of paying) invalidate(id);
    invalidate(args.toAccountId);
    return { action: 'moved', credits: moved };
  }

  /**
   * What the receiver was already granted for the period arriving with a
   * transfer, or 0.
   *
   * Compared with `samePeriod`: the webhook's expiry and the REST API's for
   * one period do not agree on the milliseconds.
   */
  async function duplicateGrant(
    accountId: string,
    receiver: Awaited<ReturnType<typeof readAccountRow>>,
    periodEndMs: number | null,
  ): Promise<number> {
    if (!receiver?.plan || receiver.source === 'insider') return 0;
    if (!samePeriod(receiver.periodEndMs, periodEndMs)) return 0;
    const grant = await client.execute({
      sql: 'SELECT credits FROM credit_ledger WHERE id = ?',
      args: [`grant:${accountId}:period:${receiver.periodEndMs ?? 'lifetime'}`],
    });
    return Number(grant.rows[0]?.credits ?? 0);
  }

  // -- Guests ------------------------------------------------------------------

  /**
   * The ledger an app user id belongs to.
   *
   * Four cases, and the last two are the ones with teeth:
   *
   *  - a bare id is a Logto subject, because that is what the app passes to
   *    `Purchases.logIn`, and the column stores the prefixed form;
   *  - a `guest:` id is a device that bought without an account, and it is
   *    already its own ledger key;
   *  - a `guest:` id that has since been LINKED belongs to the account it was
   *    linked to. RevenueCat will not move a subscription off an identified
   *    id, so renewals keep arriving under the guest id for as long as the
   *    subscription lives. Without this lookup they would credit an identity
   *    nobody can sign in as;
   *  - an anonymous id (`$RCAnonymousID:…`) is no ledger at all. The SDK
   *    starts every install on one and keeps it as an alias after `logIn`, so
   *    RevenueCat lists it beside the real id, in a TRANSFER's
   *    `transferred_from` and `transferred_to` above all. Read as a Logto
   *    subject it became `account:$RCAnonymousID:…`: a row nobody can sign in
   *    as, which a transfer moved a reader's whole plan onto, and which the
   *    reconcile then granted a fresh month of its own.
   */
  async function ledgerKeyFor(appUserId: string): Promise<string | null> {
    if (appUserId.startsWith(ANONYMOUS_PREFIX)) return null;
    if (appUserId.startsWith(GUEST_PREFIX)) {
      const linked = await client.execute({
        sql: 'SELECT linked_account_id FROM guest_identities WHERE guest_id = ?',
        args: [appUserId],
      });
      const linkedTo = linked.rows[0]?.linked_account_id;
      if (linkedTo === DELETED_ACCOUNT) return null;
      return linkedTo == null ? appUserId : String(linkedTo);
    }
    return appUserId.startsWith(ACCOUNT_PREFIX) ? appUserId : `${ACCOUNT_PREFIX}${appUserId}`;
  }

  /**
   * Move a guest's plan and history onto the account they have just made.
   *
   * The reason this exists rather than leaning on RevenueCat: what `logIn`
   * does from one IDENTIFIED id to another is not something their own
   * guidance settles - it may alias the two together, or it may switch and
   * leave the subscription where it was. Both readings are survivable here
   * and neither is relied on. If it aliases, later events arrive under the
   * account and find this row already waiting; if it does not, they keep
   * arriving under `guest:<uuid>` and the link recorded here is what
   * redirects them, for as long as the subscription lives.
   *
   * Refused when the account already holds something of its own, per the
   * decision in `GUEST-ACCESS-PLAN.md`: no silent merge, and no arithmetic on
   * two balances nobody asked us to combine. A leftover balance from a lapsed
   * plan counts as something of its own, because deleting it would be quietly
   * throwing away credits somebody paid for.
   *
   * One batch, so a crash cannot leave the plan moved and the link unwritten,
   * or the other way about. `usage_events` rows stay where they are: they are
   * metering history rather than anything the reader is shown, and rewriting
   * them would be a large write for no one's benefit.
   */
  async function linkGuest(args: { guestId: string; accountId: string }): Promise<LinkResult> {
    // One link at a time. Each decides from what it reads and then writes, and
    // two at once would both read a device nobody has joined yet.
    const result = linking.then(() => linkGuestNow(args));
    linking = result.catch(() => undefined);
    return result;
  }

  let linking: Promise<unknown> = Promise.resolve();

  async function linkGuestNow(args: { guestId: string; accountId: string }): Promise<LinkResult> {
    /*
     * This exact pair, already joined. Answered as a success, because it is
     * one: the work this call asks for is done.
     *
     * Before the guard below, deliberately. A second attempt for the same
     * pair finds the account row holding the plan it was itself given a
     * moment ago, reads that as "this account already has one of its own",
     * and tells a reader who has paid once that they have paid twice. That
     * is not hypothetical - a dropped response on the first attempt is all
     * it takes, and the app is built to retry.
     */
    const guest = await client.execute({
      sql: 'SELECT linked_account_id FROM guest_identities WHERE guest_id = ?',
      args: [args.guestId],
    });
    const linkedTo = guest.rows[0]?.linked_account_id as string | null | undefined;
    if (linkedTo === args.accountId) {
      return { linked: true, balance: await readEntitlement(args.accountId) };
    }
    /*
     * A guest joins one account, once. A token minted before the link is
     * good for an hour, and without this it could link the same guest to a
     * second account, which would send the first account's renewals - still
     * arriving under the guest id - to somebody else.
     */
    if (linkedTo != null) return { linked: false, reason: 'guest_linked_elsewhere' };

    const target = await readAccountRow(args.accountId);
    /*
     * The refusal is for an account with a plan of its OWN running: two live
     * subscriptions, one reader, and no arithmetic anybody asked us to do.
     * Or a turn in flight, which a re-key under it would break.
     *
     * NOT for credits left over from a plan that has ended. `clearPlan` keeps
     * the balance when a subscription lapses, deliberately, so a reader who
     * once subscribed and stopped still has a row with money in it and no
     * plan. That used to read as "this account already has its own plan" and
     * refuse, which told a reader with no plan at all that they had one, and
     * left the plan they had just bought stranded on the phone.
     */
    if (target && (target.plan != null || target.reserved > 0)) {
      return { linked: false, reason: 'account_has_plan' };
    }

    const source = await readAccountRow(args.guestId);
    /**
     * What the account already held, which comes along rather than being
     * deleted. The target row is removed below to make room for the guest's,
     * and without this that removal would quietly take their leftover credits
     * with it.
     */
    const carried = target?.balance ?? 0;

    const atMs = now();
    const statements = [];
    /*
     * Only when the guest has a row to move. A guest whose purchase has not
     * reached the webhook yet has nothing here, and the old code would still
     * have deleted the account's row to make room for a row that never came.
     * The link itself is still recorded, so the webhook, when it lands,
     * resolves through it to the account.
     */
    if (source) {
      if (target) {
        if (carried > 0) {
          statements.push({
            sql: 'UPDATE account_credits SET balance = balance + ? WHERE account_id = ?',
            args: [carried, args.guestId],
          });
        }
        statements.push({
          // Still without a plan. One granted since it was read keeps its row,
          // the move below then meets it, and the whole batch is undone.
          sql: 'DELETE FROM account_credits WHERE account_id = ? AND plan IS NULL AND reserved = 0',
          args: [args.accountId],
        });
      }
      statements.push(
        {
          sql: `UPDATE account_credits SET account_id = ?, updated_at_ms = ?
                WHERE account_id = ?`,
          args: [args.accountId, atMs, args.guestId],
        },
        {
          sql: 'UPDATE credit_ledger SET account_id = ? WHERE account_id = ?',
          args: [args.accountId, args.guestId],
        },
      );
      // No ledger row for what was carried: the rows it came from are already
      // the account's, and a second one would count it twice.
    }
    /*
     * A turn or a sentence still running for the device. It is settled against
     * whoever its event names, and the balance and its hold are moving, so the
     * open events move with them. Finished ones stay where they are.
     */
    statements.push({
      sql: `UPDATE usage_events SET account_id = ? WHERE account_id = ? AND status = 'started'`,
      args: [args.accountId, args.guestId],
    });
    /*
     * Read-aloud's running remainder, the fraction of a credit spent but not
     * yet debited (`tts-billing.ts`). It follows the money: left on the guest
     * it would never be charged, and dropped it would be a few sentences on
     * the house each time somebody links.
     */
    statements.push(
      {
        sql: `INSERT INTO tts_spend (account_id, pending_nanousd, updated_at_ms)
              SELECT ?, pending_nanousd, ? FROM tts_spend WHERE account_id = ?
              ON CONFLICT(account_id) DO UPDATE SET
                pending_nanousd = tts_spend.pending_nanousd + excluded.pending_nanousd,
                updated_at_ms = excluded.updated_at_ms`,
        args: [args.accountId, atMs, args.guestId],
      },
      { sql: 'DELETE FROM tts_spend WHERE account_id = ?', args: [args.guestId] },
    );
    statements.push({
      sql: `UPDATE guest_identities
            SET linked_account_id = ?, linked_at_ms = ?
            WHERE guest_id = ? AND linked_account_id IS NULL`,
      args: [args.accountId, atMs, args.guestId],
    });
    await client.batch(statements, 'write');

    invalidate(args.guestId);
    invalidate(args.accountId);
    return { linked: true, balance: await readEntitlement(args.accountId) };
  }

  // -- Insiders ----------------------------------------------------------------

  // Built here, after everything it is handed exists. `readEntitlement` above
  // reaches it only when called, by which time it has been assigned.
  const insider = createInsiderTerms({
    client,
    now,
    readAccount: readAccountRow,
    grantMonthly,
    clearPlan,
    readEntitlement,
  });

  // -- The turn lifecycle ------------------------------------------------------

  async function peekCredits(
    accountId: string,
  ): Promise<{ plan: PlanId | null; available: number } | null> {
    const row = await readAccountRow(accountId);
    if (!row) return null;
    return {
      plan: row.plan && row.plan in CREDIT_PLANS ? row.plan : null,
      available: Math.max(0, row.balance - row.reserved),
    };
  }

  async function reserveCredits(args: {
    accountId: string;
    usageEventId: string;
    credits: number;
  }): Promise<ReserveResult> {
    const credits = Math.max(0, Math.floor(args.credits));
    const atMs = now();

    /*
     * The gate, in one statement. `plan IS NOT NULL` is part of it: an
     * expired subscription leaves a cache row with a leftover balance, and
     * that balance is a record, not spendable credit - refusing it here means
     * the metering route's own plan check can never be the only thing between
     * a lapsed reader and an inference bill.
     *
     * `rowsAffected === 0` covers "no row", "no plan" and "not enough" in one
     * read; the classification query below runs only on the failure path,
     * where a concurrent grant or settle changing the answer between the two
     * statements costs a slightly wrong error message and nothing else.
     */
    const gate = await client.execute({
      sql: `UPDATE account_credits
            SET reserved = reserved + ?, updated_at_ms = ?
            WHERE account_id = ? AND plan IS NOT NULL AND balance - reserved >= ?`,
      args: [credits, atMs, args.accountId, credits],
    });
    if (gate.rowsAffected === 0) {
      const row = await readAccountRow(args.accountId);
      if (!row || row.plan == null) return { allowed: false, reason: 'no_subscription' };
      return {
        allowed: false,
        reason: 'insufficient_credits',
        available: Math.max(0, row.balance - row.reserved),
        required: credits,
      };
    }

    /*
     * Stamp the event so the hold is findable - the sweep looks for stamped
     * holds on `'started'` events, and settle reads the stamped amount back.
     * If the stamp lands on nothing, the hold is compensated immediately:
     * an untracked hold would understate the reader's available credits
     * until a reconcile, and there is no legitimate way to reach this branch
     * (the event is created before credits are reserved), so it throws rather
     * than pretends.
     */
    const stamp = await client.execute({
      sql: `UPDATE usage_events SET credits_reserved = ?
            WHERE id = ? AND status = 'started'`,
      args: [credits, args.usageEventId],
    });
    if (stamp.rowsAffected === 0) {
      await releaseHold(args.accountId, credits, atMs);
      throw new Error(
        `[Billing] reserveCredits: usage event '${args.usageEventId}' is missing or no longer 'started'. ` +
          'The event must be reserved before credits are.',
      );
    }
    return { allowed: true };
  }

  async function settleCredits(args: {
    usageEventId: string;
    actualCredits: number;
    modelId?: string;
    usage?: SettleUsage;
    priceSnapshot?: PriceSnapshot;
    description?: string;
    omitZeroLedgerRow?: boolean;
  }): Promise<SettleResult> {
    const debit = Math.max(0, Math.floor(args.actualCredits));
    const usage = args.usage ?? {};
    const snapshot = args.priceSnapshot;
    const atMs = now();

    /*
     * The single-winner gate. Only a caller whose UPDATE touches the row
     * settles it; a retry, a late arrival after the sweep, or a duplicate
     * stream-end sees zero rows and stops without touching money.
     */
    const transition = await client.execute({
      sql: `UPDATE usage_events SET
          status = 'completed',
          model_id = COALESCE(?, model_id),
          completed_at_ms = ?,
          prompt_tokens = ?,
          cached_prompt_tokens = ?,
          completion_tokens = ?,
          total_tokens = ?,
          cost_usd = ?,
          credits_charged = ?,
          input_price_snapshot = ?,
          output_price_snapshot = ?
        WHERE id = ? AND status = 'started'
        RETURNING account_id, model_id, credits_reserved`,
      args: [
        args.modelId ?? null,
        atMs,
        usage.promptTokens ?? null,
        usage.cachedPromptTokens ?? null,
        usage.completionTokens ?? null,
        usage.totalTokens ?? null,
        usage.costUsd ?? null,
        debit,
        snapshot?.inputPricePerMillion ?? null,
        snapshot?.outputPricePerMillion ?? null,
        args.usageEventId,
      ],
    });
    const won = transition.rows[0];
    if (!won) return { settled: false };

    // The event row names the account; the caller's opinion is not consulted,
    // so a wiring mistake cannot debit the wrong reader.
    const owner = String(won.account_id);
    const hold = Math.max(0, Number(won.credits_reserved ?? 0));
    const modelId = won.model_id == null ? null : String(won.model_id);

    /*
     * A turn is checked for a balance before it starts and charged what it
     * cost afterwards, so the last one can cost more than is left. It takes the
     * balance to zero and no lower. Read and written in one transaction, so the
     * ledger row below says what really moved and still sums to the balance.
     */
    const [before, updated] = await client.batch(
      [
        { sql: 'SELECT balance FROM account_credits WHERE account_id = ?', args: [owner] },
        {
          sql: `UPDATE account_credits
                SET balance = MAX(0, balance - ?), reserved = MAX(0, reserved - ?), updated_at_ms = ?
                WHERE account_id = ?
                RETURNING balance`,
          args: [debit, hold, atMs, owner],
        },
      ],
      'write',
    );
    const balanceRow = updated.rows[0];
    if (!balanceRow) {
      /*
       * The event is marked complete, so nothing can double-charge, but there
       * is no cache row to debit and no balance to write the ledger against.
       * Reaching this at all is a wiring bug - a turn settled for an account
       * that never held one - so it is said loudly and nothing is invented.
       */
      console.error(
        `[Billing] Settled event '${args.usageEventId}' for '${owner}' but no ` +
          'account_credits row exists. Nothing was debited and nothing was charged.',
      );
      return { settled: true, balance: 0 };
    }

    const balance = Number(balanceRow.balance);
    const taken = Number(before.rows[0]?.balance ?? 0) - balance;
    if (taken !== debit) {
      await client.execute({
        sql: 'UPDATE usage_events SET credits_charged = ? WHERE id = ?',
        args: [taken, args.usageEventId],
      });
    }
    if (debit === 0 && args.omitZeroLedgerRow) {
      // The balance did not move, so the ledger still sums to it without a
      // row; the event row keeps the record of what was spent.
      invalidate(owner);
      return { settled: true, balance };
    }
    await insertLedgerRow({
      id: `usage:${args.usageEventId}`,
      accountId: owner,
      type: 'AI_USAGE',
      // Not `-taken`, which would write a negative zero for a free turn.
      credits: 0 - taken,
      balanceAfter: balance,
      modelId,
      requestId: args.usageEventId,
      description: args.description,
      atMs,
    });
    invalidate(owner);
    return { settled: true, balance };
  }

  async function releaseReservation(args: {
    usageEventId: string;
    error?: string;
  }): Promise<boolean> {
    const atMs = now();
    const transition = await client.execute({
      sql: `UPDATE usage_events SET
          status = 'errored',
          completed_at_ms = ?,
          error = COALESCE(?, error)
        WHERE id = ? AND status = 'started'
        RETURNING account_id, credits_reserved`,
      args: [atMs, args.error ?? null, args.usageEventId],
    });
    const won = transition.rows[0];
    if (!won) return false;

    const hold = Math.max(0, Number(won.credits_reserved ?? 0));
    await releaseHold(String(won.account_id), hold, atMs);
    return true;
  }

  /**
   * Release the holds of turns that never came home.
   *
   * A crash mid-stream leaves the event `'started'` and the hold in place;
   * nothing else will ever touch either. The same single-winner gate applies,
   * so a turn that settles a moment after being swept is not released twice -
   * and a settle that wins the row first makes the sweep's update a no-op.
   * `isRunning` names the ones still going, which will settle themselves.
   */
  async function sweepStaleReservations(isRunning: (usageEventId: string) => boolean = () => false): Promise<number> {
    const atMs = now();
    const stale = await client.execute({
      sql: `SELECT id FROM usage_events
            WHERE status = 'started'
              AND credits_reserved IS NOT NULL
              AND credits_reserved > 0
              AND created_at_ms <= CASE WHEN kind = 'transcribe' THEN ? ELSE ? END`,
      args: [atMs - TRANSCRIPT_RESERVATION_MS, atMs - STALE_RESERVATION_MS],
    });

    let swept = 0;
    for (const row of stale.rows) {
      const id = String(row.id);
      if (isRunning(id)) continue;
      const transition = await client.execute({
        sql: `UPDATE usage_events SET
            status = 'errored',
            completed_at_ms = ?,
            error = 'Reservation swept: the turn never settled.'
          WHERE id = ? AND status = 'started'
          RETURNING account_id, credits_reserved`,
        args: [atMs, id],
      });
      const won = transition.rows[0];
      if (!won) continue;
      await releaseHold(
        String(won.account_id),
        Math.max(0, Number(won.credits_reserved ?? 0)),
        atMs,
      );
      swept += 1;
    }
    return swept;
  }

  // -- The repair --------------------------------------------------------------

  /**
   * Rebuild the cache from the ledger.
   *
   * The sum is the truth and the cache is a misreading of it, so the repair
   * is a write to the cache alone. No correcting row goes into the ledger -
   * the credits did not move, and an adjustment row would change the very sum
   * the balance is being rebuilt from. (`ADMIN_ADJUSTMENT` exists for a
   * founder correcting a balance by hand, which is a movement of credit and
   * will get its own row when the admin route exists.)
   *
   * Idempotent by construction: against a healed cache the difference reads
   * zero and nothing happens.
   */
  async function reconcileBalance(accountId: string): Promise<ReconcileResult> {
    const atMs = now();
    const totalResult = await client.execute({
      sql: 'SELECT COALESCE(SUM(credits), 0) AS total FROM credit_ledger WHERE account_id = ?',
      args: [accountId],
    });
    const total = Number(totalResult.rows[0]?.total ?? 0);

    const row = await readAccountRow(accountId);
    const current = row?.balance ?? 0;
    const adjusted = total - current;
    if (row) {
      await client.execute({
        sql: 'UPDATE account_credits SET balance = ?, updated_at_ms = ? WHERE account_id = ?',
        args: [total, atMs, accountId],
      });
    } else if (total !== 0) {
      /*
       * Ledger rows with no cache row (a crash between the two writes of a
       * grant on a first purchase). The row is created with no plan: whatever
       * plan it belonged to is a question the entitlement answer, not the
       * balance arithmetic, is allowed to reopen.
       */
      await client.execute({
        sql: `INSERT INTO account_credits (account_id, balance, reserved, updated_at_ms)
              VALUES (?, ?, 0, ?)`,
        args: [accountId, total, atMs],
      });
    }
    invalidate(accountId);
    return { balance: total, adjusted };
  }

  async function readPeriodSpend(accountId: string): Promise<PeriodSpend> {
    // The ledger says what each spend cost, its usage record what it was for.
    const result = await client.execute({
      sql: `SELECT e.kind AS kind, SUM(-l.credits) AS spent
            FROM credit_ledger l
            LEFT JOIN usage_events e ON e.id = l.request_id
            WHERE l.account_id = ?
              AND l.type = 'AI_USAGE'
              AND l.created_at_ms >= COALESCE(
                (SELECT period_start_ms FROM account_credits WHERE account_id = ?), 0)
            GROUP BY e.kind`,
      args: [accountId, accountId],
    });
    const spend: PeriodSpend = { chats: 0, listening: 0, transcripts: 0 };
    for (const row of result.rows) {
      spend[spendBucket(row.kind == null ? null : String(row.kind))] += Math.max(0, Number(row.spent));
    }
    return spend;
  }

  async function readLedger(
    accountId: string,
    limit: number,
  ): Promise<
    {
      id: string;
      type: string;
      credits: number;
      balanceAfter: number;
      modelId: string | null;
      requestId: string | null;
      description: string | null;
      createdAt: string;
    }[]
  > {
    const result = await client.execute({
      sql: `SELECT id, type, credits, balance_after, model_id, request_id, description, created_at_ms
            FROM credit_ledger
            WHERE account_id = ?
            ORDER BY created_at_ms DESC, id DESC
            LIMIT ?`,
      args: [accountId, limit],
    });
    return result.rows.map((row) => ({
      id: String(row.id),
      type: String(row.type),
      credits: Number(row.credits),
      balanceAfter: Number(row.balance_after),
      modelId: row.model_id == null ? null : String(row.model_id),
      requestId: row.request_id == null ? null : String(row.request_id),
      description: row.description == null ? null : String(row.description),
      createdAt: new Date(Number(row.created_at_ms)).toISOString(),
    }));
  }

  return {
    readEntitlement,
    readPeriodSpend,
    syncEntitlement,
    grantMonthly,
    ledgerKeyFor,
    clearPlan,
    transferPlan,
    linkGuest,
    peekCredits,
    reserveCredits,
    settleCredits,
    releaseReservation,
    sweepStaleReservations,
    reconcileBalance,
    issueInsiderInvite: insider.issueInvite,
    listInsiderInvites: insider.listInvites,
    redeemInsiderInvite: insider.redeemInvite,
    sweepInsiderRegrants: insider.sweepRegrants,
    readLedger,
  };
}

/*
 * The production instance, bound to the shared database client. The bound
 * names below are what callers import, so a call site reads the same as
 * `db.ts`'s functions; the factory above is what the tests import.
 */
export const billing = createBillingService({ client: db });

export const {
  readEntitlement,
  grantMonthly,
  clearPlan,
  linkGuest,
  peekCredits,
  reserveCredits,
  settleCredits,
  releaseReservation,
  sweepStaleReservations,
  reconcileBalance,
  issueInsiderInvite,
  redeemInsiderInvite,
  sweepInsiderRegrants,
  readLedger,
} = billing;
