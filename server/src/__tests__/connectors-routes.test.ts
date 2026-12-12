import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectorStatus } from 'samwell-shared';

import { stubBuffer } from './stub-connector.js';

/*
 * The whole sign-in, through the real routes and a real SQLite file, against a
 * pretend Buffer. Only who is asking is faked.
 */
const dir = mkdtempSync(join(tmpdir(), 'samwell-connectors-'));
process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
process.env.CONNECTOR_TOKEN_KEY = randomBytes(32).toString('base64');
process.env.CONNECTOR_PUBLIC_URL = 'https://cloud.test';
// Buffer is offered only with a client made by hand in Buffer.
process.env.BUFFER_CLIENT_ID = 'client-1';

vi.mock('../identity.js', () => ({
  readIdentity: async (c: { req: { header: (name: string) => string | undefined } }) => {
    const id = c.req.header('x-test-identity') ?? 'account:reader';
    return { id, sub: id, kind: id.startsWith('guest:') ? 'guest' : 'account' };
  },
}));

const { db, deleteAccountData, initDb } = await import('../db.js');
const { connectorRoutes, redactSignInQuery } = await import('../connectors/routes.js');
const { authorizationRequest } = await import('../connectors/oauth.js');
const { PROVIDERS } = await import('../connectors/config.js');
const { appUrlIn, returnPage } = await import('../connectors/return-page.js');
const { connectorStore } = await import('../connectors/default-store.js');

let buffer: ReturnType<typeof stubBuffer>;

beforeAll(initDb);

beforeEach(async () => {
  buffer = stubBuffer();
  vi.stubGlobal('fetch', buffer.fetch);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await db.batch(
    ['DELETE FROM connector_connections', 'DELETE FROM connector_sign_ins', 'DELETE FROM connector_clients'],
    'write',
  );
});

afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

function send(method: string, path: string, body?: unknown, identity = 'account:reader') {
  return connectorRoutes.request(path, {
    method,
    headers: { 'x-test-identity': identity, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

async function list(identity?: string): Promise<ConnectorStatus[]> {
  const response = await send('GET', '/', undefined, identity);
  return ((await response.json()) as { connectors: ConnectorStatus[] }).connectors;
}

async function start(identity?: string, returnScheme = 'opencitadel-dev') {
  const response = await send('POST', '/buffer/start', { returnScheme }, identity);
  return ((await response.json()) as { url: string }).url;
}

/** The browser coming back from Buffer to our callback. */
function comeBack(callbackUrl: string) {
  const url = new URL(callbackUrl);
  return connectorRoutes.request(`/callback${url.search}`);
}

/** Start, approve, come back: where the app is sent, with its ticket. */
async function approveInBrowser(identity?: string): Promise<URL> {
  return appUrl(await comeBack(buffer.approve(await start(identity))));
}

/** The page we answer the browser with: it must hold the app's address. */
async function appUrl(response: Response): Promise<URL> {
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toContain('text/html');
  const address = appUrlIn(await response.text());
  expect(address).not.toBeNull();
  return new URL(address!);
}

async function connect(identity?: string) {
  const back = await approveInBrowser(identity);
  const response = await send('POST', '/finish', { ticket: back.searchParams.get('ticket') }, identity);
  expect(response.status).toBe(200);
}

async function count(table: string): Promise<number> {
  return Number((await db.execute(`SELECT COUNT(*) AS n FROM ${table}`)).rows[0]!.n);
}

describe('who may connect', () => {
  it('lists Buffer, Notion and Readwise, none of them connected', async () => {
    const none = { connected: false, enabled: false, needsReconnect: false };
    expect(await list()).toEqual([
      { id: 'buffer', ...none },
      { id: 'notion', ...none },
      { id: 'readwise', ...none },
    ]);
  });

  it('turns a guest away', async () => {
    const response = await send('GET', '/', undefined, 'guest:abc');
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'sign_in_required' });
    expect((await send('POST', '/buffer/start', { returnScheme: 'opencitadel' }, 'guest:abc')).status).toBe(403);
  });

  it('will not start a connector it does not offer', async () => {
    expect((await send('POST', '/google_calendar/start', { returnScheme: 'opencitadel' })).status).toBe(404);
    expect((await send('POST', '/nonsense/start', { returnScheme: 'opencitadel' })).status).toBe(404);
  });
});

describe('signing in', () => {
  it('asks with PKCE, a state and the resource', async () => {
    const asked = new URL(await start());
    expect(asked.origin + asked.pathname).toBe('https://auth.buffer.com/auth');
    expect(asked.searchParams.get('code_challenge_method')).toBe('S256');
    expect(asked.searchParams.get('code_challenge')).toBeTruthy();
    expect(asked.searchParams.get('state')!.length).toBeGreaterThan(20);
    expect(asked.searchParams.get('resource')).toBe('https://mcp.buffer.com/mcp');
    expect(asked.searchParams.get('redirect_uri')).toBe('https://cloud.test/connectors/callback');
    expect(asked.searchParams.get('scope')).toContain('posts:write');
  });

  it('signs in as the client made by hand, and registers nothing', async () => {
    const asked = new URL(await start());
    expect(asked.searchParams.get('client_id')).toBe('client-1');
    expect(buffer.log.registrations).toBe(0);
  });

  it('registers itself once, not once a reader, for a provider with no client made by hand', async () => {
    // Notion and Readwise are such providers; the pretend one is Buffer with
    // its client made by hand set aside for this test.
    const made = PROVIDERS.buffer.staticClient;
    PROVIDERS.buffer.staticClient = undefined;
    try {
      const back = 'https://cloud.test/connectors/callback';
      await authorizationRequest(connectorStore, 'buffer', back, 'state-one');
      await authorizationRequest(connectorStore, 'buffer', back, 'state-two');
    } finally {
      PROVIDERS.buffer.staticClient = made;
    }
    expect(buffer.log.registrations).toBe(1);
    expect(buffer.log.registeredNames).toEqual(['Open Citadel']);
  });

  it('sends the app back to its own scheme with a ticket, and connects on the ticket', async () => {
    const back = await approveInBrowser();
    expect(`${back.protocol}//${back.host}${back.pathname}`).toBe('opencitadel-dev://callback/connectors');
    expect(back.searchParams.get('connector')).toBe('buffer');
    // No token on the way to the phone.
    expect(back.toString()).not.toContain('access-');
    // Not connected until the app says so.
    expect((await list())[0]!.connected).toBe(false);

    await send('POST', '/finish', { ticket: back.searchParams.get('ticket') });
    expect((await list()).filter((one) => one.connected)).toEqual([
      { id: 'buffer', connected: true, enabled: true, needsReconnect: false },
    ]);
    expect(buffer.log.tokenRequests[0]).toMatchObject({
      grant_type: 'authorization_code',
      resource: 'https://mcp.buffer.com/mcp',
    });
  });

  it('keeps the tokens sealed in the database', async () => {
    await connect();
    const rows = await db.execute('SELECT * FROM connector_connections');
    expect(JSON.stringify(rows.rows)).not.toMatch(/access-|refresh-/);
  });

  it('refuses a state it is not waiting on, without spending the code', async () => {
    const callback = new URL(buffer.approve(await start()));
    callback.searchParams.set('state', 'made-up');
    const response = await comeBack(callback.toString());

    expect(response.status).toBe(400);
    expect(response.headers.get('location')).toBeNull();
    expect(await response.text()).toContain('This sign-in has expired');
    expect(buffer.log.tokenRequests).toHaveLength(0);
    expect((await list())[0]!.connected).toBe(false);
  });

  it('spends the code once, and a repeat of the same return address gets the same link', async () => {
    const callback = buffer.approve(await start());
    const first = await appUrl(await comeBack(callback));
    const again = await appUrl(await comeBack(callback));

    // The same sign-in, not a new one: one exchange, and the same ticket.
    expect(again.toString()).toBe(first.toString());
    expect(buffer.log.tokenRequests).toHaveLength(1);
    // The ticket itself is still good once.
    const ticket = first.searchParams.get('ticket');
    expect((await send('POST', '/finish', { ticket })).status).toBe(200);
    expect((await send('POST', '/finish', { ticket })).status).toBe(400);
  });

  it('treats two requests at once as one sign-in', async () => {
    const callback = buffer.approve(await start());
    const [a, b] = await Promise.all([comeBack(callback), comeBack(callback)]);
    expect((await appUrl(a)).toString()).toBe((await appUrl(b)).toString());
    expect(buffer.log.tokenRequests).toHaveLength(1);
  });

  it('answers with a page that opens the app, and a button for when it will not', async () => {
    const response = await comeBack(buffer.approve(await start()));
    const page = await response.text();
    expect(response.headers.get('location')).toBeNull();
    expect(page).toContain('id="open"');
    expect(page).toContain('location.href=');
    expect(appUrlIn(page)).toMatch(/^opencitadel-dev:\/\/callback\/connectors\?connector=buffer&ticket=/);
  });

  it.each(['https', 'evil', 'opencitadel-dev://x', 'OPENCITADEL'])(
    'refuses to send the reader back to %s',
    async (returnScheme) => {
      const response = await send('POST', '/buffer/start', { returnScheme });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'bad_return_scheme' });
      expect(await count('connector_sign_ins')).toBe(0);
    },
  );

  it('tells the app when they said no', async () => {
    const state = new URL(await start()).searchParams.get('state')!;
    const response = await connectorRoutes.request(`/callback?error=access_denied&state=${state}`);
    expect((await appUrl(response)).toString()).toBe(
      'opencitadel-dev://callback/connectors?connector=buffer&error=denied',
    );
  });

  it('tells the app when the code is no good', async () => {
    const callback = new URL(buffer.approve(await start()));
    callback.searchParams.set('code', 'forged');
    const response = await comeBack(callback.toString());
    expect((await appUrl(response)).search).toContain('error=failed');
  });

  it('gives back a sign-in that another account tries to collect', async () => {
    // Somebody starts on their own account and gets another person to approve.
    const back = await approveInBrowser('account:attacker');
    const response = await send('POST', '/finish', { ticket: back.searchParams.get('ticket') }, 'account:victim');

    expect(response.status).toBe(400);
    expect(buffer.log.revoked.length).toBeGreaterThan(0);
    expect((await list('account:attacker'))[0]!.connected).toBe(false);
    expect((await list('account:victim'))[0]!.connected).toBe(false);
  });

  it('says so when the provider cannot be reached', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    const response = await send('POST', '/buffer/start', { returnScheme: 'opencitadel' });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'provider_unavailable' });
  });

  it('keeps the code and the state out of the request log', () => {
    expect(redactSignInQuery('<-- GET /connectors/callback?code=abc&state=def')).toBe('<-- GET /connectors/callback');
    expect(redactSignInQuery('--> GET /connectors 200 3ms')).toBe('--> GET /connectors 200 3ms');
  });
});

describe('switching off and disconnecting', () => {
  it('switches a connection off and on', async () => {
    await connect();
    await send('PATCH', '/buffer', { enabled: false });
    expect((await list())[0]).toMatchObject({ connected: true, enabled: false });
    await send('PATCH', '/buffer', { enabled: true });
    expect((await list())[0]).toMatchObject({ enabled: true });
  });

  it('revokes at the provider, then forgets', async () => {
    await connect();
    const response = await send('DELETE', '/buffer');

    expect(await response.json()).toMatchObject({ revoked: true });
    expect(buffer.log.revoked[0]).toMatch(/^refresh-/);
    expect(buffer.log.revoked[1]).toMatch(/^access-/);
    expect(await count('connector_connections')).toBe(0);
  });

  it('forgets even when the provider will not answer, and says it did not', async () => {
    await connect();
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    expect(await (await send('DELETE', '/buffer')).json()).toMatchObject({ revoked: false });
    expect(await count('connector_connections')).toBe(0);
  });
});

describe('deleting the account', () => {
  it('revokes everything it gave us, collected or not, and leaves no rows', async () => {
    await connect('account:leaving');
    await connect('account:staying');
    // A second sign-in approved but never collected.
    await approveInBrowser('account:leaving');
    buffer.log.revoked.length = 0;

    await deleteAccountData('account:leaving');

    // A refresh and an access token for each of the two.
    expect(buffer.log.revoked).toHaveLength(4);
    expect(await count('connector_connections')).toBe(1);
    expect(await count('connector_sign_ins')).toBe(0);
    expect((await list('account:staying'))[0]!.connected).toBe(true);
  });

  it('still deletes when the provider is down', async () => {
    await connect('account:leaving');
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    await deleteAccountData('account:leaving');
    expect(await count('connector_connections')).toBe(0);
  });
});
