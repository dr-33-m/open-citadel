/**
 * Settling a turn: reading what it cost off the stream, charging it, and
 * telling the app its balance and which brain answered.
 */
import type { StreamChunk } from '@tanstack/ai';
import { costToCredits, type CloudModelOption } from 'samwell-shared';

import { peekCredits, releaseReservation, settleCredits } from '../billing.js';
import { updateUsageEvent } from '../db.js';
import { findServedModel, type KnownModel } from '../model-directory.js';
import { brainChunk, servedModelId } from './brain.js';
import { modelCharge } from './charge.js';
import { markTurnOver, markTurnRunning } from './running.js';
import type { Spent } from './spend.js';

export type MeteredBilling = {
  accountId: string;
  /** Dollars one neuron buys on this reader's plan. */
  creditValue: number;
  /** Dollars spent outside the model's own tokens (web searches), read at the settle. */
  extraCostUsd: () => number;
  /** False when the run ended without asking the model anything. See `createOneRun`. */
  calledModel: () => boolean;
  /** Whether the reader's side closed the connection: stop pressed, or the network gone. */
  stopped: () => boolean;
  /** What had been spent by then. See `spentSoFar`. */
  spent: () => Promise<Spent | null>;
};

export type MeteredRun = {
  usageEventId: string;
  threadId: string;
  /** What was asked for: the router, or a model named outright. */
  requestedModel: string;
  /** The server's own model rows, for naming and pricing what answered. */
  catalogue: CloudModelOption[];
};

function extractUsage(chunk: StreamChunk) {
  const usage = (chunk as { usage?: unknown }).usage as
    | {
        promptTokens?: number;
        completionTokens?: number;
        totalTokens?: number;
        cost?: number;
        promptTokensDetails?: { cachedTokens?: number } | null;
      }
    | undefined;

  const cached = usage?.promptTokensDetails?.cachedTokens;

  return {
    promptTokens: usage?.promptTokens ?? null,
    cachedPromptTokens: typeof cached === 'number' && cached >= 0 ? cached : null,
    completionTokens: usage?.completionTokens ?? null,
    totalTokens: usage?.totalTokens ?? null,
    costUsd: usage?.cost ?? null,
  };
}

/** Charge a finished turn, and return the balance chunk the app draws from. */
async function settle(
  chunk: StreamChunk,
  run: MeteredRun,
  billing: MeteredBilling,
  servedId: string | null,
  served: KnownModel | null,
): Promise<StreamChunk> {
  const usage = extractUsage(chunk);
  const extraUsd = billing.extraCostUsd();
  // A request that only carries an approval to the app costs nothing, and
  // `costToCredits` never charges less than one.
  const free = !billing.calledModel() && extraUsd === 0;
  const charge = modelCharge(usage, served, run.catalogue);
  const costUsd = charge.costUsd + extraUsd;
  if (!free && charge.source !== 'reported') {
    console.warn(
      `[Samwell Cloud] No cost reported for ${servedId ?? run.requestedModel}; priced at the ${charge.source} rate.`,
    );
  }
  const settled = await settleCredits({
    usageEventId: run.usageEventId,
    actualCredits: free ? 0 : costToCredits(costUsd, billing.creditValue),
    omitZeroLedgerRow: free,
    modelId: servedId ?? undefined,
    // The recorded cost is everything the turn spent, searches too.
    usage: free ? usage : { ...usage, costUsd },
    priceSnapshot: charge.pricing ?? undefined,
  });
  const fresh = await peekCredits(billing.accountId);
  return {
    type: 'CUSTOM',
    name: 'samwell-credits',
    value: {
      balance: settled.settled ? settled.balance : fresh?.available ?? null,
      available: fresh?.available ?? null,
    },
    threadId: run.threadId,
    runId: run.usageEventId,
    timestamp: Date.now(),
  } as StreamChunk;
}

/**
 * A turn that ended without finishing. One the reader stopped is charged what
 * had been spent by then; one that failed costs nothing, and the record says
 * why.
 */
async function abandon(usageEventId: string, billing: MeteredBilling | null, error: string) {
  if (!billing) return updateUsageEvent(usageEventId, { status: 'errored', error });
  if (billing.stopped()) {
    const spent = await billing.spent();
    const costUsd = (spent?.costUsd ?? 0) + billing.extraCostUsd();
    if (costUsd > 0) {
      await settleCredits({
        usageEventId,
        actualCredits: costToCredits(costUsd, billing.creditValue),
        modelId: spent?.modelId ?? undefined,
        usage: { costUsd },
        description: 'Stopped before the end',
      });
      return;
    }
  }
  await releaseReservation({ usageEventId, error });
}

/**
 * The run's stream, metered as it passes. `billing` is null for a turn on the
 * house, which is recorded but charged to nobody.
 */
export async function* meterStream(
  stream: AsyncIterable<StreamChunk>,
  run: MeteredRun,
  billing: MeteredBilling | null,
): AsyncIterable<StreamChunk> {
  const { usageEventId, threadId, requestedModel } = run;
  let settled = false;
  markTurnRunning(usageEventId);

  try {
    for await (const chunk of stream) {
      if (chunk.type === 'RUN_FINISHED') {
        settled = true;
        const asked = billing?.calledModel() ?? true;
        const servedId = asked ? servedModelId(chunk) : null;
        const served = servedId ? findServedModel(servedId, run.catalogue) : null;
        let balance: StreamChunk | null = null;
        if (billing) balance = await settle(chunk, run, billing, servedId, served);
        // On the house: the turn costs real money and is recorded, but there
        // is no balance to charge and none must exist.
        else await updateUsageEvent(usageEventId, { status: 'completed', ...extractUsage(chunk) });
        /*
         * Both ahead of the terminal chunk, so a client that stops reading at
         * it still has them. A copy of the app that does not know a chunk
         * ignores it.
         */
        if (servedId && served) yield brainChunk({ modelId: servedId, label: served.label }, threadId, usageEventId);
        if (balance) yield balance;
      } else if (chunk.type === 'RUN_ERROR') {
        settled = true;
        /*
         * Said here, because nothing else says it. An error that arrives as
         * an event is not thrown, so the catch below never sees it; unlogged,
         * a request OpenRouter refused outright looked from the log like a
         * turn that simply never ended.
         */
        console.error(`[Samwell Cloud] Run error on ${requestedModel}: ${JSON.stringify(chunk).slice(0, 800)}`);
        await abandon(usageEventId, billing, chunk.message ?? 'Run error');
      }

      yield chunk;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown stream error';
    console.error('[Samwell Cloud] Stream failed:', error);
    settled = true;
    await abandon(usageEventId, billing, message);
    yield {
      type: 'RUN_ERROR',
      threadId,
      runId: usageEventId,
      model: requestedModel,
      timestamp: Date.now(),
      message,
    } as StreamChunk;
  } finally {
    try {
      if (!settled) await abandon(usageEventId, billing, 'Stream closed before a terminal event.');
    } finally {
      markTurnOver(usageEventId);
    }
  }
}
