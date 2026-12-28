/**
 * What one request has asked OpenRouter for so far, for a reply that is stopped
 * before it says what it cost.
 *
 * A finished reply reports its cost on its last event. A stopped one never gets
 * there, but the response names its generation in a header before the first word,
 * and on every event after, and OpenRouter can be asked afterwards what that
 * generation came to. Read off the response as it passes (`router-log.ts`),
 * since the adapter does not hand the id on.
 */
import type { CloudModelOption } from 'samwell-shared';

import { findServedModel } from '../model-directory.js';
import { modelCharge } from './charge.js';

interface Generation {
  id: string;
  model: string | null;
  /** Said by the stream itself, when it got that far. */
  costUsd: number | null;
  /** Events so far, which is close to the tokens written, and never more than them. None until he begins. */
  events: number;
}

export interface SpendWatch {
  /** A response has opened, with the generation its header names. */
  open(id: string | null): void;
  /** One event of a stream, as it was sent. */
  see(data: string): void;
  generations(): readonly Generation[];
}

type StreamEvent = { id?: unknown; model?: unknown; usage?: { cost?: unknown } };

export function createSpendWatch(): SpendWatch {
  const seen: Generation[] = [];
  let current: Generation | null = null;
  const begin = (id: string): Generation => {
    const generation: Generation = { id, model: null, costUsd: null, events: 0 };
    seen.push(generation);
    return generation;
  };

  return {
    open(id) {
      if (id && current?.id !== id) current = begin(id);
    },
    see(data) {
      // Every event carries the same id; only the one that names the brain and
      // the one with the cost are worth parsing.
      const isCurrent = current !== null && data.includes(`"${current.id}"`);
      if (isCurrent) current!.events += 1;
      if (isCurrent && current!.model && !data.includes('"cost"')) return;
      let event: StreamEvent;
      try {
        event = JSON.parse(data) as StreamEvent;
      } catch {
        return;
      }
      if (typeof event?.id !== 'string' || !event.id) return;
      if (current?.id !== event.id) {
        // The id on the reply is taken over the header's, so one reply is never counted as two.
        if (current?.events === 0) current.id = event.id;
        else current = begin(event.id);
        current.events = 1;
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
 * price: what was sent, and what had been written. One that had not written
 * anything is charged only what OpenRouter has a record of.
 *
 * Null when no request had been answered.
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
      if (events === 0) return 0;
      const served = model ? findServedModel(model, args.catalogue) : null;
      const usage = { costUsd: null, promptTokens: args.promptTokens, cachedPromptTokens: null, completionTokens: events };
      return modelCharge(usage, served, args.catalogue).costUsd;
    }),
  );
  return { costUsd: costs.reduce((sum, cost) => sum + cost, 0), modelId: generations.at(-1)!.model };
}
