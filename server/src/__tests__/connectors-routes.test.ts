import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectorStatus } from 'samwell-shared';

import { stubNotion } from './stub-connector.js';

/*
 * The whole sign-in, through the real routes and a real SQLite file, against a
 * pretend Notion. Only who is asking is faked.
 */
const dir = mkdtempSync(join(tmpdir(), 'samwell-connectors-'));
process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
process.env.CONNECTOR_TOKEN_KEY = randomBytes(32).toString('base64');
process.env.CONNECTOR_PUBLIC_URL = 'https://cloud.test';

vi.mock('../identity.js', () => ({
  readIdentity: async (c: { req: { header: (name: string) => string | undefined } }) => {
    const id = c.req.header('x-test-identity') ?? 'account:reader';
    return { id, sub: id, kind: id.startsWith('guest:') ? 'guest' : 'account' };
  },
}));

const { db, deleteAccountData, initDb } = await import('../db.js');
const { connectorRoutes, redactSignInQuery } = await import('../connectors/routes.js');
const { appUrlIn } = await import('../connectors/return-page.js');

let notion: ReturnType<typeof stubNotion>;

beforeAll(initDb);

beforeEach(async () => {
  notion = stubNotion();
  vi.stubGlobal('fetch', notion.fetch);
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
  const response = await send('POST', '/notion/start', { returnScheme }, identity);
  return ((await response.json()) as { url: string }).url;
}

/** The browser coming back from Notion to our callback. */
function comeBack(callbackUrl: string) {
  const url = new URL(callbackUrl);
  return connectorRoutes.request(`/callback${url.search}`);
}

/** Start, approve, come back: where the app is sent, with its ticket. */
async function approveInBrowser(identity?: string): Promise<URL> {
  return appUrl(await comeBack(notion.approve(await start(identity))));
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
  it('lists Notion and Readwise, neither of them connected', async () => {
    const none = { connected: false, enabled: false, needsReconnect: false };
    expect(await list()).toEqual([
      { id: 'notion', ...none },
      { id: 'readwise', ...none },
    ]);
  });

  it('turns a guest away', async () => {
    const response = await send('GET', '/', undefined, 'guest:abc');
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'sign_in_required' });
    expect((await send('POST', '/notion/start', { returnScheme: 'opencitadel' }, 'guest:abc')).status).toBe(403);
  });

  it('will not start a connector it does not offer', async () => {
    // Two that were built and taken out for this release.
    expect((await send('POST', '/google_calendar/start', { returnScheme: 'opencitadel' })).status).toBe(404);
    expect((await send('POST', '/buffer/start', { returnScheme: 'opencitadel' })).status).toBe(404);
    expect((await send('POST', '/nonsense/start', { returnScheme: 'opencitadel' })).status).toBe(404);
  });
});

describe('signing in', () => {
  it('asks with PKCE, a state and the resource', async () => {
    const asked = new URL(await start());
    expect(asked.origin + asked.pathname).toBe('https://mcp.notion.com/authorize');
    expect(asked.searchParams.get('code_challenge_method')).toBe('S256');
    expect(asked.searchParams.get('code_challenge')).toBeTruthy();
    expect(asked.searchParams.get('state')!.length).toBeGreaterThan(20);
    expect(asked.searchParams.get('resource')).toBe('https://mcp.notion.com/mcp');
    expect(asked.searchParams.get('redirect_uri')).toBe('https://cloud.test/connectors/callback');
    expect(asked.searchParams.get('scope')).toBe('default');
  });

  it('registers itself once, not once a reader, under the name the deployment gives it', async () => {
    await start('account:one');
    await start('account:two');
    expect(notion.log.registrations).toBe(1);
    expect(notion.log.registeredNames).toEqual(['Open Citadel']);
  });

  it('sends the app back to its own scheme with a ticket, and connects on the ticket', async () => {
    const back = await approveInBrowser();
    expect(`${back.protocol}//${back.host}${back.pathname}`).toBe('opencitadel-dev://callback/connectors');
    expect(back.searchParams.get('connector')).toBe('notion');
    // No token on the way to the phone.
    expect(back.toString()).not.toContain('access-');
    // Not connected until the app says so.
    expect((await list())[0]!.connected).toBe(false);

    await send('POST', '/finish', { ticket: back.searchParams.get('ticket') });
    expect((await list()).filter((one) => one.connected)).toEqual([
      { id: 'notion', connected: true, enabled: true, needsReconnect: false },
    ]);
    expect(notion.log.tokenRequests[0]).toMatchObject({
      grant_type: 'authorization_code',
      resource: 'https://mcp.notion.com/mcp',
    });
  });

  it('keeps the tokens sealed in the database', async () => {
    await connect();
    const rows = await db.execute('SELECT * FROM connector_connections');
    expect(JSON.stringify(rows.rows)).not.toMatch(/access-|refresh-/);
  });

  it('refuses a state it is not waiting on, without spending the code', async () => {
    const callback = new URL(notion.approve(await start()));
    callback.searchParams.set('state', 'made-up');
    const response = await comeBack(callback.toString());

    expect(response.status).toBe(400);
    expect(response.headers.get('location')).toBeNull();
    expect(await response.text()).toContain('This sign-in has expired');
    expect(notion.log.tokenRequests).toHaveLength(0);
    expect((await list())[0]!.connected).toBe(false);
  });

  it('spends the code once, and a repeat of the same return address gets the same link', async () => {
    const callback = notion.approve(await start());
    const first = await appUrl(await comeBack(callback));
    const again = await appUrl(await comeBack(callback));

    // The same sign-in, not a new one: one exchange, and the same ticket.
    expect(again.toString()).toBe(first.toString());
    expect(notion.log.tokenRequests).toHaveLength(1);
    // The ticket itself is still good once.
    const ticket = first.searchParams.get('ticket');
    expect((await send('POST', '/finish', { ticket })).status).toBe(200);
    expect((await send('POST', '/finish', { ticket })).status).toBe(400);
  });

  it('gives the ticket to nobody who knows only the state', async () => {
    const callback = notion.approve(await start());
    await comeBack(callback);
    // Whoever began the sign-in has seen its state, and never the code the approver came back with.
    const stateOnly = new URL(callback);
    stateOnly.searchParams.delete('code');
    const otherCode = new URL(callback);
    otherCode.searchParams.set('code', 'guessed');
    for (const url of [stateOnly, otherCode]) {
      const response = await comeBack(url.toString());
      expect(response.status).toBe(400);
      expect(await response.text()).not.toContain('ticket=');
    }
  });

  it('treats two requests at once as one sign-in', async () => {
    const callback = notion.approve(await start());
    const [a, b] = await Promise.all([comeBack(callback), comeBack(callback)]);
    expect((await appUrl(a)).toString()).toBe((await appUrl(b)).toString());
    expect(notion.log.tokenRequests).toHaveLength(1);
  });

  it('answers with a page that opens the app, and a button for when it will not', async () => {
    const response = await comeBack(notion.approve(await start()));
    const page = await response.text();
    expect(response.headers.get('location')).toBeNull();
    expect(page).toContain('id="open"');
    expect(page).toContain('location.href=');
    expect(appUrlIn(page)).toMatch(/^opencitadel-dev:\/\/callback\/connectors\?connector=notion&ticket=/);
  });

  it.each(['https', 'evil', 'opencitadel-dev://x', 'OPENCITADEL'])(
    'refuses to send the reader back to %s',
    async (returnScheme) => {
      const response = await send('POST', '/notion/start', { returnScheme });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'bad_return_scheme' });
      expect(await count('connector_sign_ins')).toBe(0);
    },
  );

  it('tells the app when they said no', async () => {
    const state = new URL(await start()).searchParams.get('state')!;
    const response = await connectorRoutes.request(`/callback?error=access_denied&state=${state}`);
    expect((await appUrl(response)).toString()).toBe(
      'opencitadel-dev://callback/connectors?connector=notion&error=denied',
    );
  });

  it('tells the app when the code is no good', async () => {
    const callback = new URL(notion.approve(await start()));
    callback.searchParams.set('code', 'forged');
    const response = await comeBack(callback.toString());
    expect((await appUrl(response)).search).toContain('error=failed');
  });

  it('gives back a sign-in that another account tries to collect', async () => {
    // Somebody starts on their own account and gets another person to approve.
    const back = await approveInBrowser('account:attacker');
    const response = await send('POST', '/finish', { ticket: back.searchParams.get('ticket') }, 'account:victim');

    expect(response.status).toBe(400);
    expect(notion.log.revoked.length).toBeGreaterThan(0);
    expect((await list('account:attacker'))[0]!.connected).toBe(false);
    expect((await list('account:victim'))[0]!.connected).toBe(false);
  });

  it('says so when the provider cannot be reached', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    const response = await send('POST', '/notion/start', { returnScheme: 'opencitadel' });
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
    await send('PATCH', '/notion', { enabled: false });
    expect((await list())[0]).toMatchObject({ connected: true, enabled: false });
    await send('PATCH', '/notion', { enabled: true });
    expect((await list())[0]).toMatchObject({ enabled: true });
  });

  it('revokes at the provider, then forgets', async () => {
    await connect();
    const response = await send('DELETE', '/notion');

    expect(await response.json()).toMatchObject({ revoked: true });
    expect(notion.log.revoked[0]).toMatch(/^refresh-/);
    expect(notion.log.revoked[1]).toMatch(/^access-/);
    expect(await count('connector_connections')).toBe(0);
  });

  it('forgets even when the provider will not answer, and says it did not', async () => {
    await connect();
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    expect(await (await send('DELETE', '/notion')).json()).toMatchObject({ revoked: false });
    expect(await count('connector_connections')).toBe(0);
  });
});

describe('deleting the account', () => {
  it('revokes everything it gave us, collected or not, and leaves no rows', async () => {
    await connect('account:leaving');
    await connect('account:staying');
    // A second sign-in approved but never collected.
    await approveInBrowser('account:leaving');
    notion.log.revoked.length = 0;

    await deleteAccountData('account:leaving');

    // A refresh and an access token for each of the two.
    expect(notion.log.revoked).toHaveLength(4);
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
