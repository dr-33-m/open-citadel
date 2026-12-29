/**
 * One turn's connections to providers.
 *
 * Nothing is opened until a tool is actually called, so a message that needs
 * no connector costs no request to anybody. A connection opened is kept for
 * the rest of the run and closed when the run ends.
 */
import { createMCPClient } from '@tanstack/ai-mcp';
import { CONNECTORS, type ConnectorId } from 'samwell-shared';

import type { ConnectorStore } from './store.js';
import { ReconnectNeeded, accessToken } from './tokens.js';

/** A provider slower than this is down as far as a conversation is concerned. */
const REQUEST_TIMEOUT_MS = 30_000;

type McpClient = Awaited<ReturnType<typeof createMCPClient>>;

export type ConnectorSession = ReturnType<typeof createConnectorSession>;

export function createConnectorSession(store: ConnectorStore, accountId: string) {
  const clients = new Map<ConnectorId, Promise<McpClient>>();
  /** Connectors that turned out to need signing in again during this run. */
  const lost = new Set<ConnectorId>();
  let closed = false;

  async function token(connectorId: ConnectorId, refused?: string): Promise<string> {
    try {
      return await accessToken(store, accountId, connectorId, { refused });
    } catch (error) {
      if (error instanceof ReconnectNeeded) lost.add(connectorId);
      throw error;
    }
  }

  /** `fetch` with the reader's token on it, tried once more with a new one if it is refused. */
  function authorizedFetch(connectorId: ConnectorId): typeof fetch {
    const { origin } = new URL(CONNECTORS[connectorId].url);
    return async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      // The token goes to the connector's own server and nowhere else, which
      // is also why a redirect is an error rather than followed.
      if (new URL(url).origin !== origin) throw new Error(`Refusing to send a ${connectorId} token elsewhere.`);
      const send = (bearer: string) => {
        const headers = new Headers(init?.headers);
        headers.set('Authorization', `Bearer ${bearer}`);
        return fetch(url, { ...init, headers, redirect: 'error' });
      };
      const first = await token(connectorId);
      const response = await send(first);
      if (response.status !== 401) return response;
      const retried = await send(await token(connectorId, first));
      if (retried.status !== 401) return retried;
      // A brand new token refused too: they have taken our access away.
      await store.markNeedsReconnect(accountId, connectorId);
      lost.add(connectorId);
      throw new ReconnectNeeded();
    };
  }

  function clientFor(connectorId: ConnectorId, signal?: AbortSignal): Promise<McpClient> {
    let client = clients.get(connectorId);
    if (!client) {
      client = createMCPClient({
        name: 'open-citadel',
        version: '1.7.0',
        transport: { type: 'http', url: CONNECTORS[connectorId].url, fetch: authorizedFetch(connectorId) },
        requestOptions: { timeout: REQUEST_TIMEOUT_MS },
        signal,
      });
      clients.set(connectorId, client);
      // A failed connect is not kept: a later call in the run may try again.
      client.catch(() => clients.delete(connectorId));
    }
    return client;
  }

  return {
    /** Calls one tool and returns the provider's raw result, which is not to be trusted. */
    async call(connectorId: ConnectorId, tool: string, args: Record<string, unknown>, signal?: AbortSignal) {
      if (closed) throw new Error('This run has ended.');
      const client = await clientFor(connectorId, signal);
      return client.callTool(tool, args, { signal });
    },

    needsReconnect: (connectorId: ConnectorId) => lost.has(connectorId),

    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      await Promise.allSettled([...clients.values()].map(async (client) => (await client).close()));
      clients.clear();
    },
  };
}
