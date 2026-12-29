/**
 * Sending OpenRouter's router the setting that says how much to spend.
 *
 * `cost_tier` goes on the `auto-router` plugin. The library the adapter is
 * built on drops it when it builds the request, so it is put on here, at the
 * last step before the request goes out. Only the router's own request is
 * touched: the server's own model, which answers when the router cannot, is
 * named outright and has no use for it.
 */
import { ROUTER_MODEL } from 'samwell-shared';

type Body = { model?: unknown; plugins?: Record<string, unknown>[] };

/** The same request with the router told how much to spend, or as it was. */
export async function withCostTier(request: Request, tier: string | null): Promise<Request> {
  if (!tier) return request;
  let body: Body;
  try {
    body = (await request.clone().json()) as Body;
  } catch {
    return request;
  }
  if (body.model !== ROUTER_MODEL) return request;

  // Beside whatever is already asked of the router, such as the models that may answer.
  const plugins = body.plugins ?? [];
  const router = plugins.find((plugin) => plugin.id === 'auto-router');
  body.plugins = [...plugins.filter((plugin) => plugin !== router), { ...router, id: 'auto-router', cost_tier: tier }];

  const headers = new Headers(request.headers);
  headers.delete('content-length');
  return new Request(request.url, { method: request.method, headers, body: JSON.stringify(body), signal: request.signal });
}
