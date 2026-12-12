/**
 * What this deployment has for connectors, and the server-only facts about
 * each provider. What a connector *is* (its tools, its scopes) is in
 * `samwell-shared/connectors.ts`.
 *
 * The environment is read on each call, so a changed value takes effect on the
 * next request without anything else having to know about it.
 */
import { CONNECTOR_IDS, type ConnectorId } from 'samwell-shared';

import { readTokenKeys } from './seal.js';

type Env = Record<string, string | undefined>;

export const CALLBACK_PATH = '/connectors/callback';

export interface OAuthClient {
  client_id: string;
  client_secret?: string;
}

export interface Provider {
  /**
   * The authorization server we expect. Discovery says where to sign in, and a
   * discovery that names anywhere else is refused: the list is curated, so a
   * provider that moves is a change we make, not one it makes for us.
   */
  issuer: string;
  /** Used when the discovered metadata names no revocation endpoint (Buffer's does not). */
  revocationUrl: string;
  /** Added to the sign-in address. */
  authorizeParams?: Record<string, string>;
  /**
   * A client registered by hand and kept in the environment, for a provider
   * that does not let a client register itself: Buffer, and Google Calendar
   * when it was here. Without one that provider is not offered. A provider with
   * none registers itself the first time somebody connects.
   */
  staticClient?: (env: Env) => OAuthClient | null;
}

export const PROVIDERS: Record<ConnectorId, Provider> = {
  buffer: {
    issuer: 'https://auth.buffer.com',
    revocationUrl: 'https://auth.buffer.com/token/revocation',
    // Buffer's own registration only takes a loopback return address (an
    // https one is refused with invalid_client_metadata), so an app with a
    // server of its own uses a client made by hand in Buffer, under Settings,
    // API, App Clients. A public one: Buffer's token endpoint names no
    // method but PKCE ("none"), so a secret would not be sent.
    staticClient: (env) => {
      const client_id = env.BUFFER_CLIENT_ID?.trim();
      return client_id ? { client_id } : null;
    },
  },
  // Both advertise their own sign-in and take clients that register themselves.
  notion: {
    issuer: 'https://mcp.notion.com',
    // The revocation endpoint Notion's own metadata names.
    revocationUrl: 'https://mcp.notion.com/token',
  },
  readwise: {
    issuer: 'https://readwise.io/o/',
    revocationUrl: 'https://readwise.io/o/revoke-token/',
  },
};

/** What a provider's consent screen calls us. */
const DEFAULT_CLIENT_NAME = 'Open Citadel';

/**
 * The name we register under, so a preview deployment can be told from the
 * real one on a provider's consent screen: `CONNECTOR_CLIENT_NAME`, or ours.
 * Read when a client is registered, which is once per provider and address.
 */
export function clientName(env: Env = process.env): string {
  // Printable, one line, and short: it is shown to readers by somebody else.
  const given = (env.CONNECTOR_CLIENT_NAME ?? '').replace(/[^\p{L}\p{N} ().,'-]/gu, '').trim().slice(0, 60);
  return given || DEFAULT_CLIENT_NAME;
}

/** Where a provider sends the browser back to, or null without a public address. */
export function redirectUri(env: Env = process.env): string | null {
  const base = env.CONNECTOR_PUBLIC_URL?.trim().replace(/\/+$/, '');
  return base ? `${base}${CALLBACK_PATH}` : null;
}

/**
 * The connectors this server can offer: none without somewhere to come back to
 * and a key to seal tokens with, and a provider that needs a client registered
 * by hand only once there is one.
 */
export function availableConnectors(env: Env = process.env): ConnectorId[] {
  if (!redirectUri(env) || !readTokenKeys(env)) return [];
  return CONNECTOR_IDS.filter((id) => {
    const { staticClient } = PROVIDERS[id];
    return !staticClient || staticClient(env) !== null;
  });
}
