/**
 * An answer when nothing the router offers is within the reader's means.
 *
 * `max_price` may make the router pick a cheaper model, or it may filter the
 * endpoints of whatever it already picked, in which case a low ceiling is
 * refused although cheaper models exist. Either way the reader gets an answer:
 * a refused request is sent once more to the server's own cheap model, with no
 * ceiling, and charged what it really cost.
 */
import type { AdapterYieldChunk, AnyTextAdapter, StreamChunk } from '@tanstack/ai';

/**
 * Whether a run failed because no model could take it at that price.
 *
 * OpenRouter answers 404 when restrictions leave no eligible model; the
 * adapter keeps that code on `rawEvent`.
 */
export function isPriceRefusal(chunk: StreamChunk): boolean {
  if (chunk.type !== 'RUN_ERROR') return false;
  const { rawEvent, message } = chunk as { rawEvent?: { code?: unknown }; message?: string };
  return rawEvent?.code === 404 || /max.?price/i.test(message ?? '');
}

export interface Fallback {
  adapter: AnyTextAdapter;
  /** The same options the router was sent, without what only the router takes. */
  modelOptions: Record<string, unknown>;
}

/**
 * `primary`, with `fallback` to turn to if it is refused on price. Once
 * refused, the rest of this turn's steps go straight to the fallback.
 */
export function withPriceFallback(
  primary: AnyTextAdapter,
  fallback: Fallback,
  onRetry: (reason: string) => void,
): AnyTextAdapter {
  let refused = false;
  const second: AnyTextAdapter['chatStream'] = (options) =>
    fallback.adapter.chatStream({
      ...options,
      model: fallback.adapter.model,
      modelOptions: fallback.modelOptions,
    });

  const wrapped = Object.create(primary) as AnyTextAdapter;
  wrapped.chatStream = async function* (options) {
    if (refused) {
      yield* second(options);
      return;
    }
    // A refusal comes as a start and then an error, so the start is held until
    // the next chunk says which this is.
    const held: AdapterYieldChunk[] = [];
    let answering = false;
    for await (const chunk of primary.chatStream(options)) {
      if (!answering) {
        if (chunk.type === 'RUN_STARTED') {
          held.push(chunk);
          continue;
        }
        if (isPriceRefusal(chunk as StreamChunk)) {
          refused = true;
          onRetry((chunk as { message?: string }).message ?? 'refused');
          yield* second(options);
          return;
        }
        answering = true;
        yield* held;
      }
      yield chunk;
    }
    if (!answering) yield* held;
  };
  return wrapped;
}
