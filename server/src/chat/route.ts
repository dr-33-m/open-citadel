/**
 * `POST /chat/http`: Samwell's turn, billed. Reading chat, Compass, and the
 * introduction once its free grant is spent.
 *
 * This file only wires the steps, in the order they have to happen: read the
 * request (`request.ts`), stop a runaway loop, find out who pays
 * (`admission.ts`), pick the model (`model-request.ts`) and its tools
 * (`tools.ts`), run the turn, and meter its stream (`metering.ts`).
 */
import { chat, combineStrategies, maxIterations, toHttpResponse, untilFinishReason } from '@tanstack/ai';
import { Hono } from 'hono';
import { modelsForPlan, type PlanId } from 'samwell-shared';

import { readEntitlement } from '../billing.js';
import { connectorsForTurn } from '../connectors/for-turn.js';
import { claimHouseOnboardingTurn, listCloudModels, recordUsageEvent } from '../db.js';
import { requireOpenRouterKey } from '../http-helpers.js';
import { readIdentity } from '../identity.js';
import { createOneRun } from '../one-run.js';
import { runIdentity } from '../run-request.js';
import { TOOL_LOOP_CEILING, admitRequest, turnKey } from '../tool-loop.js';
import { NO_SUBSCRIPTION, holdCredits, refuseEvent } from './admission.js';
import { chatCompaction } from './context.js';
import { disconnectSignal } from './disconnect.js';
import { meterStream, type MeteredBilling } from './metering.js';
import { modelRequestFor, pickModel } from './model-request.js';
import { personaPromptsFor } from './prompts.js';
import { chatBodyLimit, readChatRequest } from './request.js';
import { assembleTools } from './tools.js';
import { openTurns } from './turn-state.js';

export const chatRoutes = new Hono();

chatRoutes.post('/http', chatBodyLimit, async (c) => {
  requireOpenRouterKey();

  const identity = await readIdentity(c);
  const accountId = identity.id;
  const request = await readChatRequest(c);
  const { params, mode, onboardingFeeds, isNewUserTurn, thinkingBudget } = request;
  const { threadId } = params;
  const key = turnKey(accountId, threadId);

  /*
   * How many times this message has already been round the tool loop.
   *
   * First, before the onboarding grant is touched and before anything is
   * reserved or sent. A turn past the ceiling has had every chance to finish,
   * so the cheapest thing to do with the next request is nothing at all -
   * and a request that is about to be refused must not spend one of the
   * house's onboarding turns on its way to being refused.
   *
   * See `limits.ts` in samwell-shared for why forty, and why it is a backstop.
   */
  const loop = admitRequest(openTurns, key, isNewUserTurn, Date.now());
  if (!loop.allowed) {
    console.warn(
      `[Samwell Cloud] Tool loop ceiling hit: account=${accountId} ` +
        `thread=${threadId} continuations=${loop.continuations}`,
    );
    return c.json({ error: 'tool_loop_exhausted', ceiling: TOOL_LOOP_CEILING, continuations: loop.continuations }, 429);
  }

  /*
   * Onboarding is on the house, on this route as much as on the free one.
   *
   * Reaching `/chat/http` in onboarding mode means the grant is spent, which
   * says something about the account and nothing about who should pay. An
   * introduction to the app is Open Citadel's cost: a reader who reinstalls,
   * or picks up a second device, should not have their allowance spent being
   * told what the app is for. The event is still written, with its own kind,
   * so the spend is legible to us even though it is invisible to them.
   *
   * Bounded by a lifetime ceiling rather than by the grant, because "free" and
   * "unbounded" cannot both be true and `mode: 'onboarding'` is a claim the
   * client makes. Past that ceiling the turns count again, which degrades
   * rather than refuses.
   */
  const onTheHouse = mode === 'onboarding' && (await claimHouseOnboardingTurn(accountId));
  const knownModels = await listCloudModels();

  /*
   * Who pays, and what they may reach.
   *
   * A turn the reader pays for needs a plan, and the plan decides which
   * models exist for this request - not as a display nicety but as the
   * resolution universe: a stale client asking for an Archmaester model on a
   * Maester plan lands on the plan's default instead of being served
   * something it did not pay for, and the fallback chain is built from the
   * same list, so OpenRouter cannot reroute a Maester turn to an Archmaester
   * model and bill the house the difference.
   */
  const entitlement = onTheHouse ? null : await readEntitlement(accountId);
  if (!onTheHouse && !entitlement?.plan) return c.json(NO_SUBSCRIPTION, 402);
  const plan: PlanId = entitlement?.plan ?? 'maester';
  const planModels = modelsForPlan(knownModels, plan);

  const modelId = await pickModel({ mode, requested: params.forwardedProps.modelId, plan, planModels });
  const usageEventId = params.runId;

  // The event row exists before any hold is taken against it: the credit
  // reservation stamps `credits_reserved` onto it, and the sweep finds stale
  // holds by that stamp.
  await recordUsageEvent({
    id: usageEventId,
    accountId,
    modelId,
    countsTowardLimit: onTheHouse ? false : isNewUserTurn,
    // Metered separately so Compass spend is legible in the usage record, and
    // a repeat first run does not look like ordinary chat.
    ...(mode === 'compass' ? { kind: 'compass_chat' } : mode === 'onboarding' ? { kind: 'onboarding_chat' } : {}),
  });

  const connectors = await connectorsForTurn(identity, mode);
  const toolbox = assembleTools({ mode, onboardingFeeds, declaredTools: params.tools, accountId, connectors });
  const systemPrompts = [
    ...personaPromptsFor(mode, onboardingFeeds, params.tools, connectors),
    ...request.sessionSystemPrompts,
  ];
  const oneRun = createOneRun();

  let billing: MeteredBilling | null = null;
  if (!onTheHouse) {
    const admission = await holdCredits({
      accountId,
      usageEventId,
      turnKey: key,
      isNewUserTurn,
      plan,
      modelId,
      // Onboarding billed to the reader runs on the house's choice of model,
      // which need not be in the plan; every other mode is plan-scoped.
      priced: mode === 'onboarding' ? knownModels : planModels,
      conversation: request.conversation,
      systemPrompts,
      searchesWeb: toolbox.searchesWeb,
    });
    if ('refusal' in admission) return refuseEvent(c, usageEventId, admission.refusal);
    billing = { ...admission.held, extraCostUsd: toolbox.extraCostUsd, calledModel: oneRun.calledModel };
  }

  const model = modelRequestFor({ modelId, planModels, thinkingBudget });
  /*
   * Which turn, and which step of it, every line about this request is.
   *
   * The thread is cut to eight characters: enough to tell one reader's turn
   * from another in a log, not an identifier worth keeping. Without it the
   * logs could not say whether a run of requests was one turn or three, which
   * is the first question about any turn that stopped early.
   */
  const turnLabel = `thread=${threadId.slice(0, 8)} step=${loop.continuations}`;
  const abortController = disconnectSignal(c, turnLabel);

  const stream = chat({
    ...model.chatOptions,
    abortController,
    messages: request.conversation as never,
    systemPrompts,
    tools: toolbox.tools,
    ...runIdentity(params),
    // A custom strategy replaces the default, so the stop on a reply cut off
    // at its length limit is named here too.
    agentLoopStrategy: combineStrategies([maxIterations(toolbox.maxSteps), untilFinishReason(['length'])]),
    middleware: [
      oneRun.middleware,
      chatCompaction({ contextTokens: model.contextTokens, modelId, accountId, threadId }),
    ],
  });

  console.log(
    `[Samwell Cloud] ${mode} turn: ${turnLabel} model=${modelId} thinkingBudget=${thinkingBudget}` +
      (mode === 'onboarding' ? ` billed=${onTheHouse ? 'house' : 'reader'}` : ` plan=${plan}`),
  );

  // `oneRun.join` makes the agent loop's steps (a search, then the answer)
  // end in the one finish, with their summed usage, that the meter settles on.
  return toHttpResponse(meterStream(toolbox.closing(oneRun.join(stream)), usageEventId, threadId, modelId, billing), {
    abortController,
    headers: {
      'Content-Type': 'application/x-ndjson',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    },
  });
});
