/**
 * The server as an OAuth 2.1 client: PKCE, `state`, and the `resource`
 * parameter on both legs, as the MCP spec asks. Only the protocol calls; what
 * is remembered between them is `sign-in.ts` and `tokens.ts`.
 *
 * Nothing here logs a request or a response: both carry tokens.
 */
import {
  OAuthError,
  discoverOAuthServerInfo,
  exchangeAuthorization,
  refreshAuthorization,
  registerClient,
  startAuthorization,
  type OAuthTokens,
} from '@modelcontextprotocol/client';
import { CONNECTORS, type ConnectorId } from 'samwell-shared';

import { PROVIDERS, clientName, type OAuthClient } from './config.js';
import type { ConnectorStore, StoredTokens } from './store.js';

const TIMEOUT_MS = 15_000;

const timedFetch = (url: string | URL, init?: RequestInit) =>
  fetch(url, { ...init, signal: init?.signal ?? AbortSignal.timeout(TIMEOUT_MS) });

const bare = (address: string) => address.replace(/\/+$/, '');

/** Where to sign in, asked of the provider and held to the authorization server we expect. */
async function discover(connectorId: ConnectorId) {
  const resource = new URL(CONNECTORS[connectorId].url);
  const found = await discoverOAuthServerInfo(resource, { fetchFn: timedFetch });
  const metadata = found.authorizationServerMetadata;
  if (!metadata || bare(metadata.issuer) !== bare(PROVIDERS[connectorId].issuer)) {
    throw new Error(`${connectorId} did not name the authorization server expected of it.`);
  }
  return { authorizationServer: found.authorizationServerUrl, metadata, resource };
}

type Discovered = Awaited<ReturnType<typeof discover>>;

/** The client we sign in as: the one in the environment, or one we registered ourselves. */
async function clientFor(
  store: ConnectorStore,
  connectorId: ConnectorId,
  redirectUri: string,
  { authorizationServer, metadata }: Discovered,
): Promise<OAuthClient> {
  const fixed = PROVIDERS[connectorId].staticClient;
  if (fixed) {
    const client = fixed(process.env);
    if (!client) throw new Error(`${connectorId} has no client configured.`);
    return client;
  }
  const saved = await store.client<OAuthClient>(connectorId, redirectUri);
  if (saved) return saved;

  const registered = await registerClient(authorizationServer, {
    metadata,
    clientMetadata: {
      client_name: clientName(),
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
    scope: CONNECTORS[connectorId].scopes.join(' '),
    fetchFn: timedFetch,
  });
  const client: OAuthClient = {
    client_id: registered.client_id,
    ...(registered.client_secret ? { client_secret: registered.client_secret } : {}),
  };
  await store.saveClient(connectorId, redirectUri, client);
  return client;
}

/** What has to be remembered until the provider sends the browser back. */
export interface PendingAuthorization {
  codeVerifier: string;
  client: OAuthClient;
  redirectUri: string;
}

/** The address to open, and what finishing it will need. */
export async function authorizationRequest(
  store: ConnectorStore,
  connectorId: ConnectorId,
  redirectUri: string,
  state: string,
): Promise<{ url: string; pending: PendingAuthorization }> {
  const found = await discover(connectorId);
  const client = await clientFor(store, connectorId, redirectUri, found);
  const { authorizationUrl, codeVerifier } = await startAuthorization(found.authorizationServer, {
    metadata: found.metadata,
    clientInformation: client,
    redirectUrl: redirectUri,
    scope: CONNECTORS[connectorId].scopes.join(' '),
    state,
    resource: found.resource,
  });
  for (const [name, value] of Object.entries(PROVIDERS[connectorId].authorizeParams ?? {})) {
    authorizationUrl.searchParams.set(name, value);
  }
  return { url: authorizationUrl.toString(), pending: { codeVerifier, client, redirectUri } };
}

function toStored(tokens: OAuthTokens, client: OAuthClient): StoredTokens {
  return {
    accessToken: tokens.access_token,
    ...(tokens.refresh_token ? { refreshToken: tokens.refresh_token } : {}),
    ...(tokens.expires_in ? { expiresAtMs: Date.now() + Number(tokens.expires_in) * 1000 } : {}),
    clientId: client.client_id,
    ...(client.client_secret ? { clientSecret: client.client_secret } : {}),
  };
}

const clientOf = (tokens: StoredTokens): OAuthClient => ({
  client_id: tokens.clientId,
  ...(tokens.clientSecret ? { client_secret: tokens.clientSecret } : {}),
});

export async function exchangeCode(
  connectorId: ConnectorId,
  { codeVerifier, client, redirectUri }: PendingAuthorization,
  code: string,
  /** RFC 9207's issuer, if the provider sent one. Checked before the code is spent. */
  iss: string | undefined,
): Promise<StoredTokens> {
  const found = await discover(connectorId);
  const tokens = await exchangeAuthorization(found.authorizationServer, {
    metadata: found.metadata,
    clientInformation: client,
    authorizationCode: code,
    iss,
    codeVerifier,
    redirectUri,
    resource: found.resource,
    fetchFn: timedFetch,
  });
  return toStored(tokens, client);
}

export async function refreshTokens(connectorId: ConnectorId, held: StoredTokens): Promise<StoredTokens> {
  const found = await discover(connectorId);
  const client = clientOf(held);
  const tokens = await refreshAuthorization(found.authorizationServer, {
    metadata: found.metadata,
    clientInformation: client,
    refreshToken: held.refreshToken!,
    resource: found.resource,
    fetchFn: timedFetch,
  });
  return toStored(tokens, client);
}

/** The provider's error code (`invalid_grant`), or null for anything else, such as being unreachable. */
export function oauthErrorCode(error: unknown): string | null {
  return error instanceof OAuthError ? String(error.code) : null;
}

/** The sign-in itself is no good any more. Asking again gets the same answer. */
export function isDeadGrant(error: unknown): boolean {
  return ['invalid_grant', 'invalid_client', 'unauthorized_client'].includes(oauthErrorCode(error) ?? '');
}

/**
 * Tells the provider to stop honouring what it gave us. True if it said it
 * did. Never throws: a provider that is down must not stop somebody
 * disconnecting or deleting their account.
 */
export async function revokeTokens(connectorId: ConnectorId, tokens: StoredTokens): Promise<boolean> {
  const revoke = async (token: string, hint: 'refresh_token' | 'access_token') => {
    try {
      const response = await timedFetch(PROVIDERS[connectorId].revocationUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          token,
          token_type_hint: hint,
          client_id: tokens.clientId,
          ...(tokens.clientSecret ? { client_secret: tokens.clientSecret } : {}),
        }).toString(),
      });
      if (!response.ok) console.warn(`[Connectors] ${connectorId} refused a revocation (${response.status}).`);
      return response.ok;
    } catch {
      console.warn(`[Connectors] ${connectorId} could not be reached to revoke.`);
      return false;
    }
  };
  // The refresh token first: it is the one that lasts. Revoking it usually
  // takes the access token with it, so only the first answer is reported.
  if (!tokens.refreshToken) return revoke(tokens.accessToken, 'access_token');
  const revoked = await revoke(tokens.refreshToken, 'refresh_token');
  await revoke(tokens.accessToken, 'access_token');
  return revoked;
}
