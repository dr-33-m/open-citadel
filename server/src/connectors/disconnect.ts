/**
 * Letting go of a connection: tell the provider first, while we still hold the
 * token to say it with, then forget it. The second happens whatever the
 * provider answers.
 */
import type { ConnectorId } from 'samwell-shared';

import { revokeTokens } from './oauth.js';
import type { ConnectorStore } from './store.js';

/** `revoked` is false when the provider did not confirm, so the reader can be told to check there. */
export async function disconnect(
  store: ConnectorStore,
  accountId: string,
  connectorId: ConnectorId,
): Promise<{ revoked: boolean }> {
  const connection = await store.connection(accountId, connectorId);
  if (!connection) return { revoked: true };
  const revoked = connection.tokens ? await revokeTokens(connectorId, connection.tokens) : false;
  await store.deleteConnection(accountId, connectorId);
  return { revoked };
}

/**
 * Every token an account has given us, handed back. For deleting the account,
 * which removes the rows itself.
 */
export async function revokeEverything(store: ConnectorStore, accountId: string): Promise<void> {
  const connected = (await store.connections(accountId)).flatMap(({ connectorId, tokens }) =>
    tokens ? [{ connectorId, tokens }] : [],
  );
  const waiting = await store.uncollectedTokens(accountId);
  await Promise.all([...connected, ...waiting].map(({ connectorId, tokens }) => revokeTokens(connectorId, tokens)));
}
