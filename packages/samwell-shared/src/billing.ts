/**
 * What a subscription buys, and what a turn costs.
 *
 * Both halves live here because the server and the app must never disagree
 * about what a credit is worth. The server charges in credits; the app draws a
 * balance and an estimate in credits; a second copy of the arithmetic is a
 * second chance for the two to drift, and this codebase has already watched
 * that happen with the model-readiness checks.
 *
 * Pure and dependency-free, so it can be unit tested on its own.
 */

/** The three plans, cheapest first. Order is meaningful: see `planRank`. */
export type PlanId = 'maester' | 'grand_maester' | 'archmaester';

export const PLAN_ORDER: readonly PlanId[] = [
  'maester',
  'grand_maester',
  'archmaester',
] as const;

export interface CreditPlan {
  id: PlanId;
  /** Shown on the plan card. Samwell is a person, so the plans are his titles. */
  label: string;
  /** The RevenueCat entitlement lookup key. One per plan, one plan per key. */
  entitlement: string;
  /**
   * The RevenueCat package identifier inside the `default` offering.
   *
   * Named here beside the entitlement so there is one place the RevenueCat
   * objects are written down. Matching a package to a plan by pattern instead
   * would be wrong the first time it was tried: `$rc_monthly_maester` is a
   * suffix of `$rc_monthly_grand_maester`, so the cheap plan would swallow
   * the dearer one's card.
   */
  packageId: string;
  priceUsd: number;
  /** What lands in the ledger on the first purchase and every renewal. */
  monthlyCredits: number;
  /**
   * The share of the subscription that pays for inference.
   *
   * Not margin left over: this is the number the credit grant is derived FROM.
   * `creditValueUsd` divides one by the other, so changing either here changes
   * what a credit is worth and nothing else has to be touched.
   */
  aiBudgetUsd: number;
  /**
   * How many unused credits may carry into the next month.
   *
   * Half a grant. Generous enough that a light month is not punished, bounded
   * enough that a year of light use cannot become a balance that empties the
   * AI budget in a week.
   */
  rolloverCap: number;
}

export const CREDIT_PLANS: Record<PlanId, CreditPlan> = {
  maester: {
    id: 'maester',
    label: 'Maester Samwell',
    entitlement: 'maester',
    packageId: '$rc_monthly_maester',
    priceUsd: 6,
    monthlyCredits: 2_500,
    aiBudgetUsd: 2,
    rolloverCap: 1_250,
  },
  grand_maester: {
    id: 'grand_maester',
    label: 'Grand Maester Samwell',
    entitlement: 'grand_maester',
    packageId: '$rc_monthly_grand_maester',
    priceUsd: 20,
    monthlyCredits: 10_000,
    aiBudgetUsd: 8,
    rolloverCap: 5_000,
  },
  archmaester: {
    id: 'archmaester',
    label: 'Archmaester Samwell',
    entitlement: 'archmaester',
    packageId: '$rc_monthly_archmaester',
    priceUsd: 50,
    monthlyCredits: 30_000,
    aiBudgetUsd: 24,
    rolloverCap: 15_000,
  },
};

export const PLANS: CreditPlan[] = PLAN_ORDER.map((id) => CREDIT_PLANS[id]);

/**
 * What one credit is worth, in dollars.
 *
 * Derived, never written down. The temptation is to put `0.0008` in a constant
 * and be done, and it is wrong for the reason every duplicated decision is
 * wrong: the day a budget moves, one of the two numbers gets updated and the
 * other quietly starts lying. The budget and the grant are the inputs; this is
 * the only place they are divided.
 *
 * It comes out the same on all three plans today, which is deliberate. A
 * credit means one thing whatever somebody pays, so "7,423 credits" is a
 * number a reader can carry with them if they change plan.
 */
export function creditValueUsd(plan: CreditPlan): number {
  return plan.aiBudgetUsd / plan.monthlyCredits;
}

export function planRank(plan: PlanId): number {
  return PLAN_ORDER.indexOf(plan);
}

/**
 * Whether somebody on `held` can reach something gated at `needed`. Access is
 * cumulative. Every plan has the same brains and voices; plans differ in how
 * many neurons they give.
 */
export function planIncludes(held: PlanId, needed: PlanId): boolean {
  return planRank(held) >= planRank(needed);
}

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === 'string' && value in CREDIT_PLANS;
}

/** The plan a RevenueCat package identifier names, or null if it names none. */
export function planForPackage(packageId: string): PlanId | null {
  const found = PLANS.find((plan) => plan.packageId === packageId);
  return found ? found.id : null;
}

/** The plan a RevenueCat entitlement key names, or null if it names none. */
export function planForEntitlement(lookupKey: string): PlanId | null {
  const found = PLANS.find((plan) => plan.entitlement === lookupKey);
  return found ? found.id : null;
}

/**
 * The highest plan among the entitlements a customer holds.
 *
 * A customer can hold more than one at a time - an insider grant beside a
 * purchase, or the overlap during an upgrade - and the answer is always the
 * best of them rather than the first one read.
 */
export function bestPlan(entitlementKeys: readonly string[]): PlanId | null {
  let best: PlanId | null = null;
  for (const key of entitlementKeys) {
    const plan = planForEntitlement(key);
    if (plan && (best === null || planRank(plan) > planRank(best))) best = plan;
  }
  return best;
}

// -- Cost --------------------------------------------------------------------

/**
 * A model's prices, per million tokens.
 *
 * Never hardcoded anywhere. These are pulled from OpenRouter's own model
 * metadata and stored on the catalog row, because providers change them and a
 * table of numbers written into the app is wrong the month after it is
 * written. A usage record also snapshots the two it was charged at, so a
 * historical row stays accurate after a price change.
 */
export interface ModelPricing {
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  /**
   * What a cached input token costs, when the provider caches at all.
   *
   * Not a rounding detail. Samwell re-sends a persona, a book grounding and
   * thirty-three tool schemas on every turn, and measurement on real traffic
   * put the median call at 95% cached. Ignoring this overstates the cost of a
   * conversation by roughly two and a half times, which would have meant
   * pricing the plans for money nobody was going to spend.
   *
   * Null means the provider does not publish one, and every token is charged
   * at the full input rate.
   */
  cachedInputPricePerMillion: number | null;
}

/** Tokens one turn actually used. `cachedInputTokens` is a subset of `inputTokens`. */
export interface TokenWorkload {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
}

const PER_MILLION = 1_000_000;

export function modelCostUsd(pricing: ModelPricing, workload: TokenWorkload): number {
  const cached = Math.max(0, Math.min(workload.cachedInputTokens, workload.inputTokens));
  const fresh = Math.max(0, workload.inputTokens - cached);
  const cachedRate = pricing.cachedInputPricePerMillion ?? pricing.inputPricePerMillion;

  return (
    (fresh / PER_MILLION) * pricing.inputPricePerMillion +
    (cached / PER_MILLION) * cachedRate +
    (Math.max(0, workload.outputTokens) / PER_MILLION) * pricing.outputPricePerMillion
  );
}

/**
 * Dollars to credits, always rounded up.
 *
 * Up rather than nearest, so a long run of very cheap turns can never add up
 * to real spend that was charged as nothing. The floor is one credit per
 * turn, which on the cheapest model is worth less than a tenth of a cent and
 * is the price of having a number to show at all.
 */
export function costToCredits(costUsd: number, creditValue: number): number {
  if (!(creditValue > 0)) return 0;
  return Math.max(1, Math.ceil(costUsd / creditValue));
}

// -- Forecasting -------------------------------------------------------------

/**
 * What a typical turn sends and gets back.
 *
 * Seeded from real traffic rather than modelled: the p75 turn in the
 * OpenRouter activity export, where 201 user turns were grouped from 734 API
 * calls. p75 rather than the median because an estimate shown to a reader
 * should under-promise, and well below the mean because the mean is dragged by
 * a runaway-tool-loop tail that the loop ceiling exists to prevent.
 *
 * One user turn, not one API call. Samwell's tools are client tools, so a
 * single message can be several round trips and any per-message number that
 * counts calls is wrong by about four times.
 *
 * The server uses it where it must guess: the least a request is assumed to
 * send, and the cached share of a turn whose provider reported none.
 */
export const FORECAST_WORKLOAD: TokenWorkload = {
  inputTokens: 12_817,
  cachedInputTokens: 10_611,
  outputTokens: 458,
};

/**
 * How many of a turn's prompt tokens to charge at the cached rate.
 *
 * Prefers what the provider reported, and falls back to a share only when
 * nothing was reported. The direction matters and is not symmetric: assuming
 * LESS caching than really happened bills a reader for fresh tokens at ten
 * times the price they actually cost, so a reported number is always taken
 * over a guess. On real traffic the median call was 95% cached, so the gap
 * between the two is most of what a turn costs.
 *
 * Clamped to the prompt itself, because a provider reporting more cached
 * tokens than it read would otherwise make a turn cost less than nothing.
 */
export function resolveCachedTokens(
  promptTokens: number,
  reportedCachedTokens: number | null | undefined,
  fallbackShare: number,
): number {
  const prompt = Math.max(0, promptTokens);
  const reported =
    typeof reportedCachedTokens === 'number' && Number.isFinite(reportedCachedTokens)
      ? Math.max(0, reportedCachedTokens)
      : null;
  const share = Math.min(1, Math.max(0, fallbackShare));
  return Math.min(prompt, reported ?? Math.floor(prompt * share));
}

// -- Balance -----------------------------------------------------------------

export type CreditSource = 'subscription' | 'insider';

export type LedgerEntryType =
  | 'MONTHLY_GRANT'
  | 'UPGRADE_GRANT'
  | 'AI_USAGE'
  | 'REFUND'
  | 'ADMIN_ADJUSTMENT'
  | 'EXPIRATION'
  | 'LINK_CARRY'
  | 'TRANSFER_IN'
  | 'TRANSFER_OUT';

/**
 * What the app draws, and what `GET /billing/me` answers.
 *
 * `available` is `balance - reserved`, and decides whether something can be
 * started: what is reserved belongs to turns already in flight. It is not what
 * a reader has left, since a hold is a guess at a cost and most of it comes
 * back. That is `neuronsLeft`, and it is what the app shows.
 */
export interface CreditBalance {
  plan: PlanId | null;
  source: CreditSource | null;
  balance: number;
  reserved: number;
  available: number;
  /** The plan's monthly grant, for drawing a meter against. */
  grant: number;
  periodEndsAt: string | null;
  /**
   * When an insider plan stops for good, which is not when its period does:
   * a year's code is granted a month at a time. Null for a store plan, whose
   * end is the store's to say.
   */
  termEndsAt: string | null;
}

/** What a finished turn says is left (`samwell-credits`): both already at or above nothing. */
export type TurnCredits = Pick<CreditBalance, 'available' | 'balance'>;

/**
 * What a reader has left, holds included: a reply being written is not spent
 * yet, and showing its hold as spent read as a charge of many times its cost.
 * None without a plan, whose leftover balance cannot be spent.
 */
export function neuronsLeft(balance: Pick<CreditBalance, 'plan' | 'balance'>): number {
  return balance.plan ? Math.max(0, balance.balance) : 0;
}

/** Neurons spent since this period began, by what they went on. For the usage page. */
export interface PeriodSpend {
  /** Samwell's replies, and the small work around them (titles, tags, notes). */
  chats: number;
  /** Cloud voices reading aloud. */
  listening: number;
  /** Podcast transcripts. */
  transcripts: number;
}

/** Which of those a usage record's `kind` counts toward. */
export function spendBucket(kind: string | null): keyof PeriodSpend {
  if (kind === 'tts') return 'listening';
  if (kind === 'transcribe' || kind === 'transcribe_names') return 'transcripts';
  return 'chats';
}

export const NO_PLAN_BALANCE: CreditBalance = {
  plan: null,
  source: null,
  balance: 0,
  reserved: 0,
  available: 0,
  grant: 0,
  periodEndsAt: null,
  termEndsAt: null,
};

/**
 * The balance after a renewal lands.
 *
 * Rollover is capped rather than uncapped, so what the house may owe in any
 * one month is bounded. Anything above the cap is written off, and the caller
 * records that as an `EXPIRATION` row so a reader can see it happened rather
 * than finding credits quietly missing.
 */
export function applyMonthlyGrant(
  currentBalance: number,
  plan: CreditPlan,
): { balance: number; granted: number; expired: number } {
  const carried = Math.min(Math.max(0, currentBalance), plan.rolloverCap);
  const expired = Math.max(0, currentBalance - carried);
  return {
    balance: carried + plan.monthlyCredits,
    granted: plan.monthlyCredits,
    expired,
  };
}
