/**
 * Connecting, in three steps.
 *
 * 1. The app asks to start (signed in). It gets an address to open.
 * 2. The provider sends the browser back here with a code. The `state` says
 *    whose sign-in it is; the code is swapped for tokens, which wait, and the
 *    browser is sent on to the app with a one-time ticket.
 * 3. The app hands the ticket back (signed in). Only now is it connected.
 *
 * Step 3 is what stops a borrowed link. Without it, somebody could start a
 * sign-in on their own account, send the address to another person, and have
 * that person's Notion attached to the sender. The ticket lands on the phone
 * that approved, and that phone is not signed in as the sender.
 */
import { createHash, randomBytes } from 'node:crypto';

import { CONNECTOR_RETURN_PATH, CONNECTOR_RETURN_SCHEMES, type ConnectorId } from 'samwell-shared';

import { redirectUri } from './config.js';
import {
  authorizationRequest,
  exchangeCode,
  oauthErrorCode,
  revokeTokens,
  type PendingAuthorization,
} from './oauth.js';
import type { ConnectorStore, StoredTokens } from './store.js';

/** Long enough to find a password; short enough that a stray address is soon useless. */
const AUTHORIZE_TTL_MS = 10 * 60_000;
const FINISH_TTL_MS = 5 * 60_000;

const randomId = () => randomBytes(32).toString('base64url');
/** What is stored is the hash, so reading the database does not give a usable one. */
const hashed = (value: string) => createHash('sha256').update(value, 'utf8').digest('base64url');

/**
 * Where each recent callback sent the browser, for a couple of minutes. The
 * same return address can reach us twice (a reload, a back button, a browser
 * that asks again after it would not open the app), and the second is the same
 * sign-in, not a new one: it gets the same link, and the code is not spent
 * again. The same return means the same `code` as well as the same `state`:
 * whoever started a sign-in knows its `state`, so on `state` alone they could
 * ask here for the ticket of the person who approved it.
 * In memory, so a restart forgets it, which is only a reload that has
 * to start over. The link carries a one-time ticket that only the account that
 * began the sign-in can use.
 */
const RECENT_RETURN_TTL_MS = 2 * 60_000;
const RECENT_RETURN_MAX = 200;
const recentReturns = new Map<string, { next: Promise<string | null>; until: number }>();

function rememberReturn(key: string, next: Promise<string | null>): void {
  const now = Date.now();
  for (const [stale, { until }] of recentReturns) if (until <= now) recentReturns.delete(stale);
  while (recentReturns.size >= RECENT_RETURN_MAX) recentReturns.delete(recentReturns.keys().next().value!);
  recentReturns.set(key, { next, until: now + RECENT_RETURN_TTL_MS });
}

/** Only ours: the callback must never send a ticket to another app's address. */
export function isReturnScheme(value: unknown): value is string {
  return typeof value === 'string' && (CONNECTOR_RETURN_SCHEMES as readonly string[]).includes(value);
}

/** Returns the address to open in the browser. */
export async function beginSignIn(
  store: ConnectorStore,
  accountId: string,
  connectorId: ConnectorId,
  returnScheme: string,
): Promise<string> {
  const back = redirectUri();
  if (!back) throw new Error('CONNECTOR_PUBLIC_URL is not configured.');
  const state = randomId();
  const { url, pending } = await authorizationRequest(store, connectorId, back, state);
  await store.putSignIn<PendingAuthorization>(
    hashed(state),
    'authorize',
    { accountId, connectorId, returnScheme, secret: pending },
    AUTHORIZE_TTL_MS,
  );
  return url;
}

/**
 * The provider sending the browser back. Returns where to send it next, or
 * null when the `state` is not one we are waiting on, in which case there is
 * nowhere safe to send it.
 */
export async function handleCallback(
  store: ConnectorStore,
  query: { state?: string; code?: string; iss?: string; error?: string },
): Promise<string | null> {
  if (!query.state) return null;
  const signInId = hashed(query.state);
  const key = hashed(JSON.stringify([query.state, query.code ?? null, query.error ?? null]));
  const again = recentReturns.get(key);
  if (again && again.until > Date.now()) return again.next;
  // Remembered while it is still being worked out, so two requests at once are
  // one sign-in; forgotten again if there was nothing to send the browser to.
  const next = returnAddress(store, query, signInId);
  rememberReturn(key, next);
  try {
    const address = await next;
    if (!address) recentReturns.delete(key);
    return address;
  } catch (error) {
    recentReturns.delete(key);
    throw error;
  }
}

/** The address to send the browser on to, from a sign-in we are waiting on. */
async function returnAddress(
  store: ConnectorStore,
  query: { state?: string; code?: string; iss?: string; error?: string },
  key: string,
): Promise<string | null> {
  const signIn = await store.takeSignIn<PendingAuthorization>(key, 'authorize');
  if (!signIn) return null;

  const { connectorId, returnScheme } = signIn;
  const toApp = (params: Record<string, string>) =>
    `${returnScheme}://${CONNECTOR_RETURN_PATH}?${new URLSearchParams({ connector: connectorId, ...params })}`;

  if (query.error || !query.code) return toApp({ error: query.error === 'access_denied' ? 'denied' : 'failed' });

  try {
    const tokens = await exchangeCode(connectorId, signIn.secret, query.code, query.iss);
    const ticket = randomId();
    await store.putSignIn<StoredTokens>(hashed(ticket), 'finish', { ...signIn, secret: tokens }, FINISH_TTL_MS);
    return toApp({ ticket });
  } catch (error) {
    const code = oauthErrorCode(error);
    console.error(
      `[Connectors] ${connectorId} sign-in failed: ${code ?? (error instanceof Error ? error.name : 'unknown')}`,
    );
    // The provider has forgotten our registration: register again next time.
    if (code === 'invalid_client') await store.forgetClient(connectorId);
    return toApp({ error: 'failed' });
  }
}

/** The app collecting its sign-in. Null when the ticket is unknown, old, or someone else's. */
export async function finishSignIn(
  store: ConnectorStore,
  accountId: string,
  ticket: string,
): Promise<ConnectorId | null> {
  const waiting = await store.takeSignIn<StoredTokens>(hashed(ticket), 'finish');
  if (!waiting) return null;
  if (waiting.accountId !== accountId) {
    // Somebody else's sign-in, approved on this phone. The tokens belong to
    // whoever approved, so they are handed back rather than kept.
    console.warn(`[Connectors] ${waiting.connectorId} sign-in was finished by another account; revoked.`);
    await revokeTokens(waiting.connectorId, waiting.secret);
    return null;
  }
  await store.saveConnection(accountId, waiting.connectorId, waiting.secret);
  return waiting.connectorId;
}
