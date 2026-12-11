/**
 * One request, one finish, however many steps the agent loop took inside it.
 *
 * `chat()` runs server tools in its own loop: the model calls `web_search`,
 * the server runs it, and the model is asked again, all inside one response.
 * It sends one `RUN_STARTED` for the lot, but a `RUN_FINISHED` after each
 * step, each carrying only that step's usage. Billing needs exactly one:
 * `meterStream` settles credits on a `RUN_FINISHED`, and the settle is
 * single-winner, so settling on the first step's would charge that step alone
 * and never bill the rest.
 *
 * So each `RUN_FINISHED` is held until the stream ends, a later one replacing
 * it, and the last goes out carrying the usage of every step, summed from the
 * `onUsage` hook. Nothing else is held: the answer after a search streams as
 * it is written. A run that fails drops the held finish, so a turn that errors
 * is not charged for its first half.
 *
 * The finish is also stamped with the id of the start that went out. The
 * OpenRouter adapter makes a new run id for every model call, and `ChatClient`
 * closes runs by id.
 *
 * `MESSAGES_SNAPSHOT` is dropped. `chat()` sends the messages it holds before
 * it stops for the app (an approval, a device tool), and the app takes them as
 * its transcript. Ours are not the transcript: the system messages have been
 * lifted into the prompt, and compaction may have summarised the older turns.
 * The phone's copy is the only whole one.
 */
import type { ChatMiddleware, StreamChunk, TokenUsage } from '@tanstack/ai';

export type RunUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cost?: number;
  promptTokensDetails?: { cachedTokens: number };
};

export type OneRun = {
  /** Goes into this run's `chat({ middleware })`, to see every step's usage. */
  middleware: ChatMiddleware;
  /** The stream `chat()` returned, with its steps joined. */
  join: (stream: AsyncIterable<StreamChunk>) => AsyncIterable<StreamChunk>;
  /**
   * Whether the model was asked anything. A request that only passes on the
   * reader's approval of a device tool ends without a model call, and has
   * nothing to charge for.
   */
  calledModel: () => boolean;
};

export function createOneRun(): OneRun {
  let usage: RunUsage | undefined;
  let asked = false;
  /** A step that reported no cost, which makes the sum of the others short. */
  let uncosted = false;

  const add = (step: TokenUsage) => {
    const total = usage ?? { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    total.promptTokens += step.promptTokens ?? 0;
    total.completionTokens += step.completionTokens ?? 0;
    total.totalTokens += step.totalTokens ?? 0;
    // All or nothing: a bill that left a step out would look complete.
    if (typeof step.cost !== 'number') uncosted = true;
    if (uncosted) delete total.cost;
    else total.cost = (total.cost ?? 0) + (step.cost ?? 0);
    const cached = step.promptTokensDetails?.cachedTokens;
    if (typeof cached === 'number') {
      total.promptTokensDetails = { cachedTokens: (total.promptTokensDetails?.cachedTokens ?? 0) + cached };
    }
    usage = total;
  };

  return {
    middleware: {
      name: 'one-run',
      onConfig: (ctx) => {
        if (ctx.phase === 'beforeModel') asked = true;
      },
      onUsage: (_ctx, step) => add(step),
    },
    calledModel: () => asked,
    async *join(stream) {
      let startedAs: string | undefined;
      let finish: StreamChunk | null = null;
      /** A terminal chunk, under the id of the run the client saw start. */
      const asTheRun = (end: StreamChunk) =>
        startedAs === undefined ? end : ({ ...end, runId: startedAs } as StreamChunk);

      for await (const chunk of stream) {
        if (chunk.type === 'MESSAGES_SNAPSHOT') continue;
        if (chunk.type === 'RUN_FINISHED') {
          finish = chunk;
          continue;
        }
        if (chunk.type === 'RUN_STARTED') startedAs ??= (chunk as { runId?: string }).runId;
        if (chunk.type === 'RUN_ERROR') {
          finish = null;
          yield asTheRun(chunk);
          continue;
        }
        yield chunk;
      }

      if (finish) yield asTheRun((usage ? { ...finish, usage } : finish) as StreamChunk);
    },
  };
}
