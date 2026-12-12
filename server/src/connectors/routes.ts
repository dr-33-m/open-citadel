/**
 * `/connectors`: list, start, finish, switch on or off, disconnect, and the
 * address a provider sends the browser back to.
 *
 * Every route but the callback wants a signed-in account. The callback is the
 * browser coming from the provider, with no token to show: its `state` is what
 * says whose it is.
 */
import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { isConnectorId, type ConnectorId, type ConnectorStatus } from 'samwell-shared';
import { z } from 'zod';

import { readIdentity } from '../identity.js';
import { availableConnectors } from './config.js';
import { connectorStore as store } from './default-store.js';
import { disconnect } from './disconnect.js';
import { beginSignIn, finishSignIn, handleCallback, isReturnScheme } from './sign-in.js';
import { returnPage } from './return-page.js';

export const connectorRoutes = new Hono();

async function requireAccount(c: Context): Promise<string> {
  const identity = await readIdentity(c);
  if (identity.kind !== 'account') {
    throw new HTTPException(403, { res: c.json({ error: 'sign_in_required' }, 403) });
  }
  return identity.id;
}

function requireConnector(id: string): ConnectorId {
  if (!isConnectorId(id) || !availableConnectors().includes(id)) {
    throw new HTTPException(404, { message: 'No such connector.' });
  }
  return id;
}

async function statuses(accountId: string): Promise<ConnectorStatus[]> {
  const connections = await store.connections(accountId);
  return availableConnectors().map((id) => {
    const connection = connections.find((one) => one.connectorId === id);
    return {
      id,
      connected: Boolean(connection),
      enabled: connection?.enabled ?? false,
      needsReconnect: connection?.needsReconnect ?? false,
    };
  });
}

async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new HTTPException(400, { message: 'That request was not understood.' });
  return parsed.data;
}

connectorRoutes.get('/', async (c) => c.json({ connectors: await statuses(await requireAccount(c)) }));

/** Shown only when there is nowhere to send the browser: the sign-in is not one we are waiting on. */
const EXPIRED_PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Open Citadel</title>
<body style="font:17px/1.5 system-ui,sans-serif;padding:32px;max-width:32rem;margin:auto">
<h1 style="font-size:22px">This sign-in has expired</h1>
<p>Go back to Open Citadel and connect again.</p>`;

connectorRoutes.get('/callback', async (c) => {
  const { state, code, iss, error } = c.req.query();
  c.header('Cache-Control', 'no-store');
  c.header('Referrer-Policy', 'no-referrer');
  const next = await handleCallback(store, { state, code, iss, error });
  // A page and not a redirect: see `return-page.ts`.
  return next ? c.html(returnPage(next), 200) : c.html(EXPIRED_PAGE, 400);
});

connectorRoutes.post('/finish', async (c) => {
  const accountId = await requireAccount(c);
  const { ticket } = await readBody(c, z.object({ ticket: z.string().min(1).max(200) }));
  if (!(await finishSignIn(store, accountId, ticket))) return c.json({ error: 'sign_in_expired' }, 400);
  return c.json({ connectors: await statuses(accountId) });
});

connectorRoutes.post('/:id/start', async (c) => {
  const accountId = await requireAccount(c);
  const connectorId = requireConnector(c.req.param('id'));
  const { returnScheme } = await readBody(c, z.object({ returnScheme: z.string() }));
  if (!isReturnScheme(returnScheme)) return c.json({ error: 'bad_return_scheme' }, 400);
  try {
    return c.json({ url: await beginSignIn(store, accountId, connectorId, returnScheme) });
  } catch (error) {
    console.error(
      `[Connectors] Could not start ${connectorId}: ${error instanceof Error ? error.message : 'unknown'}`,
    );
    return c.json({ error: 'provider_unavailable' }, 502);
  }
});

connectorRoutes.patch('/:id', async (c) => {
  const accountId = await requireAccount(c);
  const connectorId = requireConnector(c.req.param('id'));
  const { enabled } = await readBody(c, z.object({ enabled: z.boolean() }));
  if (!(await store.setEnabled(accountId, connectorId, enabled))) return c.json({ error: 'not_connected' }, 404);
  return c.json({ connectors: await statuses(accountId) });
});

// Not held to what is on offer: a connector we have since withdrawn can
// still be disconnected.
connectorRoutes.delete('/:id', async (c) => {
  const accountId = await requireAccount(c);
  const connectorId = c.req.param('id');
  if (!isConnectorId(connectorId)) return c.json({ error: 'not_found' }, 404);
  const { revoked } = await disconnect(store, accountId, connectorId);
  return c.json({ revoked, connectors: await statuses(accountId) });
});

/**
 * The request log without the callback's query: it carries the sign-in's code
 * and `state`.
 */
export function redactSignInQuery(line: string): string {
  return line.replace(/(\/connectors\/callback)\?\S*/g, '$1');
}
