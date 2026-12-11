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
   * A client registered by hand and kept in the environment. Without it the
   * server registers itself with the provider the first time somebody connects.
   */
  staticClient?: (env: Env) => OAuthClient | null;
}

export const PROVIDERS: Record<ConnectorId, Provider> = {
  buffer: {
    issuer: 'https://auth.buffer.com',
    revocationUrl: 'https://auth.buffer.com/token/revocation',
  },
  google_calendar: {
    issuer: 'https://accounts.google.com',
    revocationUrl: 'https://oauth2.googleapis.com/revoke',
    // Without these Google gives no refresh token, and the connection would
    // be dead within the hour.
    authorizeParams: { access_type: 'offline', prompt: 'consent' },
    staticClient: (env) => {
      const client_id = env.GOOGLE_CALENDAR_CLIENT_ID?.trim();
      const client_secret = env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim();
      return client_id && client_secret ? { client_id, client_secret } : null;
    },
  },
};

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
