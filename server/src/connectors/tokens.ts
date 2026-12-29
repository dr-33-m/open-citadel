/**
 * An access token that works right now, refreshing it when it is about to
 * lapse or has just been refused.
 */
import type { ConnectorId } from 'samwell-shared';

import { isDeadGrant, oauthErrorCode, refreshTokens } from './oauth.js';
import type { ConnectorStore, StoredTokens } from './store.js';

/** Refresh this long before it lapses, so it does not lapse on the way. */
const EARLY_MS = 60_000;

/** Only signing in again will mend it: the provider has revoked us, or there is nothing to refresh with. */
export class ReconnectNeeded extends Error {
  constructor() {
    super('This connection has to be made again.');
    this.name = 'ReconnectNeeded';
  }
}

/**
 * One refresh at a time per connection. Providers that rotate refresh tokens
 * treat a second use of the old one as theft and revoke the lot.
 */
const refreshing = new Map<string, Promise<StoredTokens>>();

function refresh(
  store: ConnectorStore,
  accountId: string,
  connectorId: ConnectorId,
  held: StoredTokens,
): Promise<StoredTokens> {
  const key = `${accountId}:${connectorId}`;
  let running = refreshing.get(key);
  if (!running) {
    running = (async () => {
      if (held.refreshToken) {
        try {
          const fresh = await refreshTokens(connectorId, held);
          await store.updateTokens(accountId, connectorId, fresh);
          return fresh;
        } catch (error) {
          // Unreachable is not revoked: leave the connection as it is.
          if (!isDeadGrant(error)) throw error;
          if (oauthErrorCode(error) === 'invalid_client') await store.forgetClient(connectorId);
        }
      }
      await store.markNeedsReconnect(accountId, connectorId);
      throw new ReconnectNeeded();
    })().finally(() => refreshing.delete(key));
    refreshing.set(key, running);
  }
  return running;
}

export async function accessToken(
  store: ConnectorStore,
  accountId: string,
  connectorId: ConnectorId,
  /** A token the provider has just refused, so it is not handed straight back. */
  { refused }: { refused?: string } = {},
): Promise<string> {
  const connection = await store.connection(accountId, connectorId);
  if (!connection?.tokens || connection.needsReconnect) throw new ReconnectNeeded();
  const { tokens } = connection;
  const lapsing = tokens.expiresAtMs !== undefined && tokens.expiresAtMs - Date.now() < EARLY_MS;
  if (!lapsing && tokens.accessToken !== refused) return tokens.accessToken;
  return (await refresh(store, accountId, connectorId, tokens)).accessToken;
}
