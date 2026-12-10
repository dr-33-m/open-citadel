/**
 * Which model serves a turn, and everything the call to it is made with.
 */
import { openRouterText } from '@tanstack/ai-openrouter';
import { resolveContextTokens, type CloudModelOption, type PlanId } from 'samwell-shared';

import { getDefaultModelIdForPlan, getOnboardingModelId, resolveModelId } from '../db.js';
import { pickFallbackModels } from '../fallback-models.js';
import { PROVIDER_PREFERENCES } from '../openrouter.js';
import type { SamwellMode, ThinkingBudget } from './request.js';

/**
 * Which model serves this turn.
 *
 * Onboarding runs on the onboarding model, whoever is paying for it. Reaching
 * this route at all means the account's free grant is spent, so the turn is
 * billed. That decides who pays; it does not decide what to use. The
 * conversation is the same fixed script either way, tuned against the model
 * the house chose for it, and putting it on whatever frontier model the
 * reader happens to have selected makes their first run both more expensive
 * and less predictable than the one everybody else gets. Unvalidated against
 * the catalogue on purpose, exactly as the free route does it: the onboarding
 * model is the server's own choice and has no reason to appear in the list
 * the app offers readers.
 *
 * Otherwise the reader's choice if their plan reaches it, and the plan's OWN
 * default if not, rather than the first row of the list. The list is
 * cumulative, so its first row is always the cheapest tier's cheapest model -
 * handing an Archmaester that because their client sent nothing, or sent a
 * model they cannot reach, would quietly serve the dearest plan the cheapest
 * thing in the catalogue.
 */
export async function pickModel({
  mode,
  requested,
  plan,
  planModels,
}: {
  mode: SamwellMode;
  requested: unknown;
  plan: PlanId;
  planModels: CloudModelOption[];
}): Promise<string> {
  if (mode === 'onboarding') return getOnboardingModelId();
  const fallback = await getDefaultModelIdForPlan(plan);
  const ids = planModels.map((model) => model.id);
  if (typeof requested === 'string' && ids.includes(requested)) return requested;
  return ids.includes(fallback) ? fallback : resolveModelId(undefined, ids);
}

/*
 * No `max_completion_tokens`. A response ends when the model emits its stop
 * token, and every hosted model here enforces its own output ceiling; adding
 * ours on top only gave a long-but-legitimate answer one more place to get
 * clipped — which it did, three times. Length is a prompt concern (the persona
 * tells Samwell to match the question and never pad); depth is `reasoning.effort`.
 */

/**
 * Everything passed to `openRouterText` and to `chat()` about the model for
 * one turn, and the context window the turn has to fit.
 */
export function modelRequestFor({
  modelId,
  planModels,
  thinkingBudget,
}: {
  modelId: string;
  planModels: CloudModelOption[];
  thinkingBudget: ThinkingBudget;
}) {
  /*
   * Fallbacks OpenRouter may reroute to if the primary is unavailable.
   *
   * From the plan's models ONLY. This is where a Maester turn is prevented
   * from quietly landing on an Archmaester model - the reroute would cost
   * the house the difference, which is exactly the leak credits exist to
   * close. And no more than OpenRouter will take: see `pickFallbackModels`,
   * which also keeps to models that can call tools.
   */
  const fallbackModels = pickFallbackModels(planModels, modelId);

  /*
   * The smallest window the request could actually land on, not the
   * primary's.
   *
   * A fallback is a different model with a different window. Sizing the
   * request for the primary alone means a conversation trimmed to fit
   * Gemini's million tokens can be rerouted to a 128k model and overflow
   * there - the exact failure compaction exists to prevent, arriving by the
   * one path that looks like it was handled.
   */
  const contextTokens = Math.min(
    ...[
      planModels.find((model) => model.id === modelId) ?? { contextTokens: null },
      ...fallbackModels,
    ].map(resolveContextTokens),
  );

  return {
    contextTokens,
    chatOptions: {
      adapter: openRouterText(modelId as any, {
        httpReferer: process.env.OPENROUTER_HTTP_REFERER,
        appTitle: process.env.OPENROUTER_APP_TITLE ?? 'Open Citadel',
      }),
      /*
       * Off, because `@tanstack/ai` turns it on by default: it would send the
       * raw thread id as OpenRouter's `session_id`, and mark Claude requests
       * for the cache, whose writes this route's bill does not price in. See
       * `cachedOnboardingPrompt`.
       */
      promptCache: 'none' as const,
      modelOptions: {
        provider: PROVIDER_PREFERENCES,
        models: fallbackModels.map((model) => model.id) as any,
        temperature: 0.7,
        toolChoice: 'auto' as const,
        /*
         * One tool per round trip, deliberately - but this is the most
         * expensive line on this route and it should not stay unexamined.
         *
         * Samwell's tools run on the device, so every tool call ends the run
         * and the answer arrives on a fresh request carrying the whole
         * conversation again. Serial calls therefore cost O(n^2) in tokens: a
         * turn that needs five things from the library re-sends the growing
         * history five times. That is how the worst turn on record reached
         * 14.6 million prompt tokens. Parallel calls would collapse those
         * five into one.
         *
         * What was checked before leaving it off:
         *  - Approvals are NOT the blocker. The app asks about each in turn
         *    and answers them together, so the single pending slot per
         *    session in `stores/approval.ts` is never contended even if
         *    several gated calls arrive together.
         *  - The open risk is the tools themselves. They mutate the device
         *    database through `chat-tools.ts`, and nothing there is written
         *    to be safe against a sibling call interleaving with it - two
         *    goal or trackable writes in the same batch are the case to think
         *    about.
         *
         * So this is a product decision, not a billing one, and it is left as
         * it was found. The loop ceiling and the compaction ceiling already
         * bound what a turn can cost; turning this on would make turns
         * cheaper AND change how Samwell behaves, which wants its own change
         * and its own testing.
         */
        parallelToolCalls: false,
        /*
         * Ask for the reasoning back rather than leaving it internal, at the
         * effort the thinking budget names — the app's `low`/`medium`/`high`
         * are OpenRouter's own effort scale, so this is a pass-through.
         *
         * OpenRouter returns reasoning only when the request asks for it, so
         * a reasoning model's thinking was being spent and thrown away.
         * `effort` is the only reasoning field the OpenRouter adapter
         * forwards, and supplying it is itself what enables reasoning. A
         * model that cannot reason ignores it and emits no reasoning deltas,
         * which is what makes this safe to send down the whole fallback chain
         * rather than gating on a capability flag the catalogue does not
         * carry.
         */
        reasoning: { effort: thinkingBudget },
      },
    },
  };
}
