/**
 * Whether a billed turn may go ahead, and the credits held for it if so.
 */
import type { ModelMessage } from '@tanstack/ai';
import type { Context } from 'hono';
import {
  CREDIT_PLANS,
  FORECAST_WORKLOAD,
  costToCredits,
  creditValueUsd,
  modelCostUsd,
  resolveCachedTokens,
  type CloudModelOption,
  type ModelPricing,
  type PlanId,
} from 'samwell-shared';

import { peekCredits, reserveCredits } from '../billing.js';
import { estimateMessageTokens, estimateTextTokens } from '../compaction.js';
import { admitTurnSpend } from '../credit-turn.js';
import { updateUsageEvent } from '../db.js';
import { WEB_SEARCH_FALLBACK_COST_USD } from '../web-search.js';
import { CACHED_SHARE, type MeteredBilling } from './metering.js';
import { turnCredits } from './turn-state.js';

export type Refusal = { status: 402 | 429 | 503; body: Record<string, unknown> };

export const NO_SUBSCRIPTION = { error: 'no_subscription', message: 'Subscribe to talk with Samwell Cloud.' };

/**
 * Answer a refusal, and close the event row the request already opened.
 *
 * The row is written before the money checks, because the credit reservation
 * stamps it - which leaves every refused turn with a `'started'` row nothing
 * will ever settle. Marking it here keeps the record honest: a refusal is a
 * thing that happened to this account, and a `'started'` row that never
 * settles is a lie the sweep would have to ignore forever.
 */
export async function refuseEvent(c: Context, usageEventId: string, { status, body }: Refusal) {
  await updateUsageEvent(usageEventId, { status: 'errored', error: `Refused: ${String(body.error)}` });
  return c.json(body, status);
}

/**
 * How much fatter than the forecast a reservation is allowed to be.
 *
 * The estimate is a median-shaped guess; the hold must absorb ordinary
 * variance without refusing honest turns, and the settle refunds whatever is
 * left over. One and a half times covers a p75-shaped turn with room for a
 * long reply, without holding so much that a reader near their balance is
 * locked out of the message they can actually afford.
 */
const RESERVE_SAFETY = 1.5;

/**
 * What this request is expected to cost, in credits.
 *
 * Built the way the estimate shown to readers is: the request's own prompt
 * tokens at the model's snapshot prices, with the forecast's cached share
 * taken off and the forecast's output added. Both halves use the same basis,
 * so the number the app showed and the number the server holds against cannot
 * disagree by construction.
 */
function estimateCredits({
  pricing,
  creditValue,
  conversation,
  systemPrompts,
  searchesWeb,
}: {
  pricing: ModelPricing;
  creditValue: number;
  conversation: unknown[];
  /** The persona and the book grounding, re-sent on every request. */
  systemPrompts: string[];
  searchesWeb: boolean;
}): number {
  const promptTokens =
    conversation.reduce<number>((sum, message) => sum + estimateMessageTokens(message as ModelMessage), 0) +
    systemPrompts.reduce((sum, text) => sum + estimateTextTokens(text), 0);
  // No reported split exists yet - the request has not gone out - so this is
  // the one place the ratio is the whole answer.
  const cachedTokens = resolveCachedTokens(promptTokens, null, CACHED_SHARE);
  return Math.ceil(
    costToCredits(
      modelCostUsd(pricing, {
        inputTokens: promptTokens,
        cachedInputTokens: cachedTokens,
        outputTokens: FORECAST_WORKLOAD.outputTokens,
      }) +
        // Room for one web search where the turn can make one. The settle
        // charges what was actually spent, searches included; this only keeps
        // the hold honest about what the turn may do.
        (searchesWeb ? WEB_SEARCH_FALLBACK_COST_USD : 0),
      creditValue,
    ) * RESERVE_SAFETY,
  );
}

type Held = Omit<MeteredBilling, 'extraCostUsd' | 'calledModel'>;

/**
 * Price the model, check the turn against its ceiling, and hold the credits.
 *
 * The reservation is the atomic gate - `balance - reserved >= required` in one
 * UPDATE - so two concurrent turns cannot both spend the same credit (spec
 * §14). A refusal is a status with the numbers, which the app turns into the
 * reader-facing message.
 */
export async function holdCredits({
  accountId,
  usageEventId,
  turnKey,
  isNewUserTurn,
  plan,
  modelId,
  priced,
  ...estimate
}: {
  accountId: string;
  usageEventId: string;
  turnKey: string;
  isNewUserTurn: boolean;
  plan: PlanId;
  modelId: string;
  /** The models whose price may be charged for this turn. */
  priced: CloudModelOption[];
  conversation: unknown[];
  systemPrompts: string[];
  searchesWeb: boolean;
}): Promise<{ held: Held } | { refusal: Refusal }> {
  const model = priced.find((candidate) => candidate.id === modelId);
  if (!model) {
    // The plan band is empty - the deployment state `/health` reports as
    // `modelsByPlan`. Refusing beats routing an unpayable model.
    return { refusal: { status: 503, body: { error: 'no_models_for_plan', plan } } };
  }
  if (model.inputPricePerMillion == null || model.outputPricePerMillion == null) {
    // A model with no price cannot be charged, and charging nothing is the
    // one way to lose money quietly. See the column comment in `db.ts`.
    return { refusal: { status: 503, body: { error: 'model_unpriced', model: model.id } } };
  }
  const pricing: ModelPricing = {
    inputPricePerMillion: model.inputPricePerMillion,
    outputPricePerMillion: model.outputPricePerMillion,
    cachedInputPricePerMillion: model.cachedInputPricePerMillion,
  };
  const creditValue = creditValueUsd(CREDIT_PLANS[plan]);
  const required = estimateCredits({ pricing, creditValue, ...estimate });

  /*
   * Guard 4 - the money backstop. One message may not cost more than its
   * share of what the reader has left; past it, the settle that crosses
   * carries a ledger note and every further request in the turn is refused.
   * The first three guards make this unreachable in practice; this is what
   * makes the unreachable case survivable.
   */
  const available = (await peekCredits(accountId))?.available ?? 0;
  const turn = admitTurnSpend(turnCredits, turnKey, isNewUserTurn, required, available, Date.now());
  if (!turn.allowed) {
    return {
      refusal: {
        status: 429,
        body: { error: 'credit_turn_ceiling', spent: turn.spent, ceiling: turn.ceiling, available },
      },
    };
  }

  const reserve = await reserveCredits({ accountId, usageEventId, credits: required });
  if (!reserve.allowed) {
    const body =
      reserve.reason === 'insufficient_credits'
        ? { error: 'insufficient_credits', required, available: reserve.available }
        : NO_SUBSCRIPTION;
    return { refusal: { status: 402, body } };
  }
  return { held: { accountId, pricing, creditValue, turnKey, turnCeiling: turn.ceiling } };
}
