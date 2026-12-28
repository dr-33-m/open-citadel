/**
 * What one request has asked OpenRouter for so far, for a reply that is stopped
 * before it says what it cost.
 *
 * A finished reply reports its cost on its last event. A stopped one never gets
 * there, but every event names the generation it belongs to, and OpenRouter can
 * be asked afterwards what that generation came to. Read off the response as it
 * passes (`router-log.ts`), since the adapter does not hand the id on.
 */
import type { CloudModelOption } from 'samwell-shared';

import { findServedModel } from '../model-directory.js';
import { modelCharge } from './charge.js';

interface Generation {
  id: string;
  model: string | null;
  /** Said by the stream itself, when it got that far. */
  costUsd: number | null;
  /** Events so far, which is close to the tokens written, and never more than them. */
  events: number;
}

export interface SpendWatch {
  /** One event of a stream, as it was sent. */
  see(data: string): void;
  generations(): readonly Generation[];
}

type StreamEvent = { id?: unknown; model?: unknown; usage?: { cost?: unknown } };

export function createSpendWatch(): SpendWatch {
  const seen: Generation[] = [];
  let current: Generation | null = null;

  return {
    see(data) {
      // Every event carries the same id; only the first of a generation and
      // the one with its cost are worth parsing.
      const isCurrent = current !== null && data.includes(`"${current.id}"`);
      if (isCurrent) current!.events += 1;
      if (isCurrent && !data.includes('"cost"')) return;
      let event: StreamEvent;
      try {
        event = JSON.parse(data) as StreamEvent;
      } catch {
        return;
      }
      if (typeof event?.id !== 'string' || !event.id) return;
      if (current?.id !== event.id) {
        current = { id: event.id, model: null, costUsd: null, events: 1 };
        seen.push(current);
      }
      if (typeof event.model === 'string') current.model = event.model;
      if (typeof event.usage?.cost === 'number') current.costUsd = event.usage.cost;
    },
    generations: () => seen,
  };
}

export interface Spent {
  costUsd: number;
  /** The brain that was writing when it stopped. */
  modelId: string | null;
}

/**
 * What a stopped request came to. Each generation's own cost where its stream
 * gave one, else OpenRouter's record of it, else its tokens at the brain's
 * price: what was sent, and what had been written.
 *
 * Null when no brain had begun to answer.
 */
export async function spentSoFar(args: {
  watch: SpendWatch;
  promptTokens: number;
  catalogue: CloudModelOption[];
  lookup: (generationId: string) => Promise<number | null>;
}): Promise<Spent | null> {
  const generations = args.watch.generations();
  if (generations.length === 0) return null;
  const costs = await Promise.all(
    generations.map(async ({ id, model, costUsd, events }) => {
      const known = costUsd ?? (await args.lookup(id));
      if (known !== null) return known;
      const served = model ? findServedModel(model, args.catalogue) : null;
      const usage = { costUsd: null, promptTokens: args.promptTokens, cachedPromptTokens: null, completionTokens: events };
      return modelCharge(usage, served, args.catalogue).costUsd;
    }),
  );
  return { costUsd: costs.reduce((sum, cost) => sum + cost, 0), modelId: generations.at(-1)!.model };
}
