/**
 * Everything a turn's request to OpenRouter is made with.
 *
 * `modelRequestFor` is the one place these options are built. The router is
 * given no list of ours to choose from and no `models` array: it fails over
 * within its own pool. The one exception is a request with an image in it,
 * which may only go to a model that can see (`vision.ts`).
 *
 * **A constraint on who may answer goes in `modelOptionsFor`**, which builds
 * both the router's request and the retry on the server's own model, so it
 * holds for both. The image one needs nothing on the retry: that model can
 * already see (`pickUtilityModel` accepts no model that cannot).
 */
import { createHash } from 'node:crypto';

import type { AnyTextAdapter } from '@tanstack/ai';
import { openRouterText } from '@tanstack/ai-openrouter';
import { DEPTH_COST_TIER, ROUTER_MODEL, type Depth } from 'samwell-shared';

import { PROVIDER_PREFERENCES } from '../openrouter.js';
import { maxPriceFor, type MaxPrice } from './price-ceiling.js';
import { withPriceFallback } from './price-fallback.js';
import { routerHttpClient } from './router-log.js';
import type { SpendWatch } from './spend.js';

/**
 * The conversation, as OpenRouter knows it: the same for every request of a
 * thread, so the router can weigh the cache it would throw away by switching,
 * and saying nothing about whose thread it is.
 */
export function sessionIdFor(accountId: string, threadId: string): string {
  return createHash('sha256').update(`samwell:${accountId}:${threadId}`).digest('hex').slice(0, 32);
}

type Routed = { maxPrice: MaxPrice; onlyModels: string[] | null };

/*
 * No `max_completion_tokens`. A response ends when the model emits its stop
 * token, and every hosted model enforces its own output ceiling; adding ours on
 * top only gave a long-but-legitimate answer one more place to get clipped —
 * which it did, three times. Length is a prompt concern (the persona tells
 * Samwell to match the question and never pad).
 *
 * No `reasoning` either: the router picks the effort, and what a model thought
 * comes back without being asked for.
 */
function modelOptionsFor({
  sessionId,
  routed,
}: {
  sessionId: string;
  /** What only the router takes. Null for a model named outright. */
  routed: Routed | null;
}) {
  return {
    provider: { ...PROVIDER_PREFERENCES, ...(routed && { maxPrice: routed.maxPrice }) },
    // A hard restriction on the router's pool, for a request with an image.
    ...(routed?.onlyModels && {
      plugins: [{ id: 'auto-router' as const, allowedModels: routed.onlyModels }],
    }),
    sessionId,
    // Claude caches only when asked; the others cache on their own and ignore this.
    ...(routed && { cacheControl: { type: 'ephemeral' as const } }),
    temperature: 0.7,
    toolChoice: 'auto' as const,
    /*
     * One tool per round trip, deliberately - but this is the most expensive
     * line on this route and it should not stay unexamined.
     *
     * Samwell's tools run on the device, so every tool call ends the run and
     * the answer arrives on a fresh request carrying the whole conversation
     * again. Serial calls therefore cost O(n^2) in tokens: a turn that needs
     * five things from the library re-sends the growing history five times.
     * That is how the worst turn on record reached 14.6 million prompt tokens.
     * Parallel calls would collapse those five into one.
     *
     * What was checked before leaving it off:
     *  - Approvals are NOT the blocker. The app asks about each in turn and
     *    answers them together, so the single pending slot per session in
     *    `stores/approval.ts` is never contended even if several gated calls
     *    arrive together.
     *  - The open risk is the tools themselves. They mutate the device
     *    database through `chat-tools.ts`, and nothing there is written to be
     *    safe against a sibling call interleaving with it - two goal or
     *    trackable writes in the same batch are the case to think about.
     *
     * It is a request, not a promise: many models, and the router itself, do
     * not list this parameter among those they take.
     */
    parallelToolCalls: false,
  };
}

function adapterFor(model: string, label: string, watch: SpendWatch, costTier: string | null = null): AnyTextAdapter {
  return openRouterText(model as never, {
    httpReferer: process.env.OPENROUTER_HTTP_REFERER,
    appTitle: process.env.OPENROUTER_APP_TITLE ?? 'Open Citadel',
    httpClient: routerHttpClient(label, costTier, watch),
  } as never) as unknown as AnyTextAdapter;
}

export interface TurnModelInput {
  /** The house's fixed model, for the introduction. Null lets the router choose. */
  fixedModel: string | null;
  /** Answers when nothing the router offers is within the reader's means. */
  fallbackModel: string;
  /** The only models the router may pick, when the request carries an image. Null otherwise. */
  seeingModels: string[] | null;
  accountId: string;
  threadId: string;
  /** What the reader has left, and what one neuron is worth in dollars. */
  neurons: number;
  creditValue: number;
  /** The estimate of what this request sends. */
  promptTokens: number;
  /** Which turn and step this is, for the log. */
  label: string;
  /** How hard the reader asked him to think. See `depth.ts` in samwell-shared. */
  depth: Depth;
  /** Notes what each answer is and costs as it streams, for a turn that is stopped. */
  watch: SpendWatch;
}

/** The adapter and `chat()` options for one turn. */
export function modelRequestFor(input: TurnModelInput) {
  const sessionId = sessionIdFor(input.accountId, input.threadId);
  const label = `${input.label} session=${sessionId.slice(0, 8)}`;
  const options = (adapter: AnyTextAdapter, routed: Routed | null) => ({
    adapter,
    /*
     * Off, because `@tanstack/ai` turns it on by default and would send the raw
     * thread id as OpenRouter's `session_id`. Ours is a hash, set above.
     */
    promptCache: 'none' as const,
    modelOptions: modelOptionsFor({ sessionId, routed }),
  });

  if (input.fixedModel) return options(adapterFor(input.fixedModel, label, input.watch), null);

  const maxPrice = maxPriceFor(input);
  const adapter = withPriceFallback(
    adapterFor(ROUTER_MODEL, label, input.watch, DEPTH_COST_TIER[input.depth]),
    {
      adapter: adapterFor(input.fallbackModel, label, input.watch),
      modelOptions: modelOptionsFor({ sessionId, routed: null }),
    },
    (reason) =>
      console.warn(
        `[Router] ${label} price_retry model=${input.fallbackModel} neurons=${input.neurons} ` +
          `max_price=${maxPrice.prompt}/${maxPrice.completion} refused=${JSON.stringify(reason.slice(0, 200))}`,
      ),
  );
  return options(adapter, { maxPrice, onlyModels: input.seeingModels });
}
