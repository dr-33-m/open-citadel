/**
 * `POST /chat/http`: Samwell's turn, billed. Reading chat, Compass, and the
 * introduction once its free grant is spent.
 *
 * This file only wires the steps, in the order they have to happen: read the
 * request (`request.ts`), stop a runaway loop, find out who pays
 * (`admission.ts`) and hold what it may cost (`hold.ts`), build the model
 * request (`model-request.ts`) and its tools (`tools.ts`), run the turn, and
 * meter its stream (`metering.ts`).
 */
import { chat, combineStrategies, maxIterations, toHttpResponse, untilFinishReason } from '@tanstack/ai';
import { Hono } from 'hono';
import { ROUTER_MODEL } from 'samwell-shared';

import { releaseReservation } from '../billing.js';
import { connectorsForTurn } from '../connectors/for-turn.js';
import {
  claimHouseOnboardingTurn,
  getOnboardingModelId,
  getUtilityModelId,
  listCloudModels,
  recordUsageEvent,
  updateUsageEvent,
} from '../db.js';
import { requireOpenRouterKey } from '../http-helpers.js';
import { readIdentity } from '../identity.js';
import { createOneRun } from '../one-run.js';
import { houseSystemPrompts, runIdentity } from '../run-request.js';
import { lookupGenerationCost } from '../tts-upstream.js';
import { TOOL_LOOP_CEILING, admitRequest, turnKey } from '../tool-loop.js';
import { admitTurn, OUT_OF_NEURONS } from './admission.js';
import { chatCompaction, estimatePromptTokens } from './context.js';
import { disconnectSignal } from './disconnect.js';
import { estimateTurnCredits, holdForTurn } from './hold.js';
import { LAZY_TOOLS_CONFIG } from './lazy-tools.js';
import { meterStream, type MeteredBilling } from './metering.js';
import { modelRequestFor } from './model-request.js';
import { personaPromptsFor } from './prompts.js';
import { chatBodyLimit, readChatRequest } from './request.js';
import { createSpendWatch, spentSoFar } from './spend.js';
import { assembleTools } from './tools.js';
import { openTurns } from './turn-state.js';
import { modelsThatSee } from './vision.js';

export const chatRoutes = new Hono();

chatRoutes.post('/http', chatBodyLimit, async (c) => {
  requireOpenRouterKey();

  const identity = await readIdentity(c);
  const accountId = identity.id;
  const request = await readChatRequest(c);
  const { params, mode, onboardingFeeds, depth, isNewUserTurn } = request;
  const { threadId } = params;
  const key = turnKey(accountId, threadId);

  /*
   * How many times this message has already been round the tool loop.
   *
   * First, before the onboarding grant is touched and before anything is
   * recorded or sent. A turn past the ceiling has had every chance to finish,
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
  // Only an account's introduction is on the house: a guest id can be made at will.
  const onTheHouse = mode === 'onboarding' && identity.kind === 'account' && (await claimHouseOnboardingTurn(accountId));

  // Who pays. A turn the reader pays for needs a plan and a neuron to spend.
  const reader = onTheHouse ? null : await admitTurn(accountId);
  if (reader && 'refusal' in reader) return c.json(reader.refusal, 402);

  // The introduction is a script tuned against one model; the router answers
  // everything else.
  const fixedModel = mode === 'onboarding' ? await getOnboardingModelId() : null;
  const requestedModel = fixedModel ?? ROUTER_MODEL;
  const usageEventId = params.runId;

  // Opened as what was asked for; the settle writes down what answered.
  await recordUsageEvent({
    id: usageEventId,
    accountId,
    modelId: requestedModel,
    countsTowardLimit: onTheHouse ? false : isNewUserTurn,
    // Metered separately so Compass spend is legible in the usage record, and
    // a repeat first run does not look like ordinary chat.
    ...(mode === 'compass' ? { kind: 'compass_chat' } : mode === 'onboarding' ? { kind: 'onboarding_chat' } : {}),
  });

  const connectors = await connectorsForTurn(identity, mode);
  const toolbox = assembleTools({ mode, onboardingFeeds, declaredTools: params.tools, accountId, connectors });
  const systemPrompts = [
    ...personaPromptsFor(mode, onboardingFeeds, params.tools, connectors),
    ...(onTheHouse ? houseSystemPrompts(request.sessionSystemPrompts) : request.sessionSystemPrompts),
  ];
  const oneRun = createOneRun();
  /*
   * Which turn, and which step of it, every line about this request is.
   *
   * The thread is cut to eight characters: enough to tell one reader's turn
   * from another in a log, not an identifier worth keeping. Without it the
   * logs could not say whether a run of requests was one turn or three, which
   * is the first question about any turn that stopped early.
   */
  const turnLabel = `thread=${threadId.slice(0, 8).replace(/[^\w-]/g, '?')} step=${loop.continuations}`;
  const fallbackModel = await getUtilityModelId();
  const catalogue = await listCloudModels();
  const promptTokens = estimatePromptTokens(request.conversation, systemPrompts);

  // Held last, with nothing left to wait for before the stream that settles it.
  let neurons = 0;
  if (reader) {
    const estimate = estimateTurnCredits(promptTokens, reader.creditValue, catalogue);
    const free = await holdForTurn({ accountId, usageEventId, estimate });
    if (free === null) {
      await updateUsageEvent(usageEventId, { status: 'errored', error: 'Refused: nothing left to hold' });
      return c.json(OUT_OF_NEURONS, 402);
    }
    neurons = free;
  }

  // Gone while this was being set up. A stream closed before it began never
  // reaches the meter, so what was held is let go here.
  const abortController = disconnectSignal(c, turnLabel);
  if (abortController.signal.aborted) {
    await releaseReservation({ usageEventId, error: 'The reader left before the reply began' });
    return c.json({ error: 'closed' }, 408);
  }

  const watch = createSpendWatch();
  const model = modelRequestFor({
    fixedModel,
    fallbackModel,
    seeingModels: request.carriesImages ? modelsThatSee(catalogue, fallbackModel) : null,
    accountId,
    threadId,
    neurons,
    creditValue: reader?.creditValue ?? 0,
    promptTokens,
    label: turnLabel,
    depth,
    watch,
  });
  const billing: MeteredBilling | null = reader && {
    accountId,
    creditValue: reader.creditValue,
    extraCostUsd: toolbox.extraCostUsd,
    calledModel: oneRun.calledModel,
    stopped: () => abortController.signal.aborted,
    spent: () =>
      spentSoFar({
        watch,
        promptTokens,
        catalogue,
        lookup: (id) => lookupGenerationCost(id, { apiKey: process.env.OPENROUTER_API_KEY as string }),
      }),
  };

  const stream = chat({
    ...model,
    abortController,
    messages: request.conversation as never,
    systemPrompts,
    tools: toolbox.tools,
    lazyToolsConfig: LAZY_TOOLS_CONFIG,
    ...runIdentity(params),
    // A custom strategy replaces the default, so the stop on a reply cut off
    // at its length limit is named here too.
    agentLoopStrategy: combineStrategies([maxIterations(toolbox.maxSteps), untilFinishReason(['length'])]),
    middleware: [oneRun.middleware, chatCompaction({ accountId, threadId })],
  });

  console.log(
    `[Samwell Cloud] ${mode} turn: ${turnLabel} model=${requestedModel}` +
      (reader ? ` plan=${reader.plan} neurons=${neurons}` : ' billed=house'),
  );

  const run = { usageEventId, threadId, requestedModel, catalogue };

  // `oneRun.join` makes the agent loop's steps (a search, then the answer)
  // end in the one finish, with their summed usage, that the meter settles on.
  return toHttpResponse(meterStream(toolbox.closing(oneRun.join(stream)), run, billing), {
    abortController,
    headers: {
      'Content-Type': 'application/x-ndjson',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    },
  });
});
