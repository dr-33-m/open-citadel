import type { Context } from 'hono';

/**
 * Stop means stop, here as well as on the phone. Without this a reader who
 * pressed stop closed the connection and nothing else: the model went on
 * writing, a server tool went on searching, and the hold sat until the sweep.
 * TanStack aborts the adapter and every running server tool through this
 * controller, and `toHttpResponse` fires it when the response stream is
 * cancelled.
 */
export function disconnectSignal(c: Context, turnLabel: string): AbortController {
  const controller = new AbortController();
  /*
   * The reader's side closed the connection before the reply was done: stop
   * pressed, the app stopping a turn itself, or the network dropping. Nothing
   * else aborts this controller (the request's own signal above, or the
   * response stream being cancelled). TanStack logs it as a "fatal" error
   * from the model's stream, which reads like the server failing; it is not,
   * and this line says what it is.
   */
  controller.signal.addEventListener(
    'abort',
    () => console.log(`[Samwell Cloud] Reader disconnected mid-reply: ${turnLabel}`),
    { once: true },
  );
  // They may have gone already: a listener added after that is never called.
  const request = c.req.raw.signal;
  if (request?.aborted) controller.abort();
  else request?.addEventListener('abort', () => controller.abort(), { once: true });
  return controller;
}
