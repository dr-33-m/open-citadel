/**
 * The connectors' tables, in raw SQL like the rest of this database.
 *
 * Takes its client rather than importing `db`, because `db.ts` itself needs
 * this: the schema is created at boot, and deleting an account revokes here.
 *
 * Everything secret goes in and comes out sealed (`seal.ts`), so nothing above
 * this file handles a ciphertext.
 */
import type { Client, Row } from '@libsql/client';
import { isConnectorId, type ConnectorId } from 'samwell-shared';

import { open, seal } from './seal.js';

/** What a provider gave us, with the client it was given to: refreshing and revoking need both. */
export interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAtMs?: number;
  clientId: string;
  clientSecret?: string;
}

export interface Connection {
  accountId: string;
  connectorId: ConnectorId;
  enabled: boolean;
  needsReconnect: boolean;
  /** Null when the row can no longer be opened (a key was dropped). */
  tokens: StoredTokens | null;
}

/**
 * The two halves of a sign-in. `authorize` waits for the provider to send the
 * browser back; `finish` holds the tokens until the app that started it asks
 * for them.
 */
export type SignInStep = 'authorize' | 'finish';

export interface SignIn<T> {
  accountId: string;
  connectorId: ConnectorId;
  returnScheme: string;
  secret: T;
}

const DDL = [
  `CREATE TABLE IF NOT EXISTS connector_connections (
    account_id      TEXT NOT NULL,
    connector_id    TEXT NOT NULL,
    enabled         INTEGER NOT NULL DEFAULT 1,
    needs_reconnect INTEGER NOT NULL DEFAULT 0,
    tokens_sealed   TEXT NOT NULL,
    key_version     INTEGER NOT NULL,
    created_at_ms   INTEGER NOT NULL,
    updated_at_ms   INTEGER NOT NULL,
    PRIMARY KEY (account_id, connector_id)
  )`,
  `CREATE TABLE IF NOT EXISTS connector_sign_ins (
    id            TEXT PRIMARY KEY,
    step          TEXT NOT NULL,
    account_id    TEXT NOT NULL,
    connector_id  TEXT NOT NULL,
    return_scheme TEXT NOT NULL,
    sealed        TEXT NOT NULL,
    key_version   INTEGER NOT NULL,
    expires_at_ms INTEGER NOT NULL
  )`,
  /* The server's own registrations with providers that let it register itself. One for everybody. */
  `CREATE TABLE IF NOT EXISTS connector_clients (
    connector_id  TEXT NOT NULL,
    redirect_uri  TEXT NOT NULL,
    sealed        TEXT NOT NULL,
    key_version   INTEGER NOT NULL,
    created_at_ms INTEGER NOT NULL,
    PRIMARY KEY (connector_id, redirect_uri)
  )`,
];

const contextOf = (connectorId: string, accountId: string) => `connector:${connectorId}:${accountId}`;

/** The row's secret, or null if no key we hold opens it. */
function openRow<T>(row: Row, column: string, context: string): T | null {
  try {
    return open<T>({ sealed: String(row[column]), keyVersion: Number(row.key_version) }, context);
  } catch (error) {
    // The message names the fault, never the content.
    console.error(`[Connectors] A sealed row would not open: ${error instanceof Error ? error.message : 'unknown'}`);
    return null;
  }
}

export function createConnectorStore(db: Client) {
  function toConnection(row: Row): Connection | null {
    const connectorId = String(row.connector_id);
    if (!isConnectorId(connectorId)) return null;
    const accountId = String(row.account_id);
    const tokens = openRow<StoredTokens>(row, 'tokens_sealed', contextOf(connectorId, accountId));
    return {
      accountId,
      connectorId,
      enabled: Number(row.enabled) === 1,
      needsReconnect: Number(row.needs_reconnect) === 1 || tokens === null,
      tokens,
    };
  }

  async function connections(accountId: string): Promise<Connection[]> {
    const result = await db.execute({
      sql: 'SELECT * FROM connector_connections WHERE account_id = ?',
      args: [accountId],
    });
    return result.rows.flatMap((row) => toConnection(row) ?? []);
  }

  return {
    async ensureSchema(): Promise<void> {
      await db.batch(DDL, 'write');
    },

    connections,

    async connection(accountId: string, connectorId: ConnectorId): Promise<Connection | null> {
      return (await connections(accountId)).find((one) => one.connectorId === connectorId) ?? null;
    },

    /** A finished sign-in: connected, switched on, and any "connect again" cleared. */
    async saveConnection(accountId: string, connectorId: ConnectorId, tokens: StoredTokens): Promise<void> {
      const { sealed, keyVersion } = seal(tokens, contextOf(connectorId, accountId));
      const now = Date.now();
      await db.execute({
        sql: `INSERT INTO connector_connections
                (account_id, connector_id, enabled, needs_reconnect, tokens_sealed, key_version, created_at_ms, updated_at_ms)
              VALUES (?, ?, 1, 0, ?, ?, ?, ?)
              ON CONFLICT (account_id, connector_id) DO UPDATE SET
                enabled = 1, needs_reconnect = 0, tokens_sealed = excluded.tokens_sealed,
                key_version = excluded.key_version, updated_at_ms = excluded.updated_at_ms`,
        args: [accountId, connectorId, sealed, keyVersion, now, now],
      });
    },

    /** Refreshed tokens. An update only, so a refresh that lands after a disconnect brings nothing back. */
    async updateTokens(accountId: string, connectorId: ConnectorId, tokens: StoredTokens): Promise<void> {
      const { sealed, keyVersion } = seal(tokens, contextOf(connectorId, accountId));
      await db.execute({
        sql: `UPDATE connector_connections SET tokens_sealed = ?, key_version = ?, needs_reconnect = 0, updated_at_ms = ?
              WHERE account_id = ? AND connector_id = ?`,
        args: [sealed, keyVersion, Date.now(), accountId, connectorId],
      });
    },

    async setEnabled(accountId: string, connectorId: ConnectorId, enabled: boolean): Promise<boolean> {
      const result = await db.execute({
        sql: 'UPDATE connector_connections SET enabled = ?, updated_at_ms = ? WHERE account_id = ? AND connector_id = ?',
        args: [enabled ? 1 : 0, Date.now(), accountId, connectorId],
      });
      return result.rowsAffected > 0;
    },

    async markNeedsReconnect(accountId: string, connectorId: ConnectorId): Promise<void> {
      await db.execute({
        sql: `UPDATE connector_connections SET needs_reconnect = 1, updated_at_ms = ?
              WHERE account_id = ? AND connector_id = ?`,
        args: [Date.now(), accountId, connectorId],
      });
    },

    async deleteConnection(accountId: string, connectorId: ConnectorId): Promise<void> {
      await db.execute({
        sql: 'DELETE FROM connector_connections WHERE account_id = ? AND connector_id = ?',
        args: [accountId, connectorId],
      });
    },

    /** Starting again replaces whatever was half done, and clears out anything that ran out of time. */
    async putSignIn<T>(id: string, step: SignInStep, signIn: SignIn<T>, ttlMs: number): Promise<void> {
      const { sealed, keyVersion } = seal(signIn.secret, contextOf(signIn.connectorId, signIn.accountId));
      const now = Date.now();
      await db.batch(
        [
          { sql: 'DELETE FROM connector_sign_ins WHERE expires_at_ms <= ?', args: [now] },
          {
            sql: 'DELETE FROM connector_sign_ins WHERE account_id = ? AND connector_id = ? AND step = ?',
            args: [signIn.accountId, signIn.connectorId, step],
          },
          {
            sql: `INSERT INTO connector_sign_ins
                    (id, step, account_id, connector_id, return_scheme, sealed, key_version, expires_at_ms)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [id, step, signIn.accountId, signIn.connectorId, signIn.returnScheme, sealed, keyVersion, now + ttlMs],
          },
        ],
        'write',
      );
    },

    /** Once only: the row is gone as it is read, so a replayed address finds nothing. */
    async takeSignIn<T>(id: string, step: SignInStep): Promise<SignIn<T> | null> {
      const result = await db.execute({
        sql: 'DELETE FROM connector_sign_ins WHERE id = ? AND step = ? AND expires_at_ms > ? RETURNING *',
        args: [id, step, Date.now()],
      });
      const row = result.rows[0];
      if (!row) return null;
      const connectorId = String(row.connector_id);
      const accountId = String(row.account_id);
      if (!isConnectorId(connectorId)) return null;
      const secret = openRow<T>(row, 'sealed', contextOf(connectorId, accountId));
      return secret === null ? null : { accountId, connectorId, returnScheme: String(row.return_scheme), secret };
    },

    /** Tokens waiting to be collected, which a deleted account must give back too. */
    async uncollectedTokens(accountId: string): Promise<{ connectorId: ConnectorId; tokens: StoredTokens }[]> {
      const result = await db.execute({
        sql: "SELECT * FROM connector_sign_ins WHERE account_id = ? AND step = 'finish'",
        args: [accountId],
      });
      return result.rows.flatMap((row) => {
        const connectorId = String(row.connector_id);
        if (!isConnectorId(connectorId)) return [];
        const tokens = openRow<StoredTokens>(row, 'sealed', contextOf(connectorId, accountId));
        return tokens ? [{ connectorId, tokens }] : [];
      });
    },

    async client<T>(connectorId: ConnectorId, redirectUri: string): Promise<T | null> {
      const result = await db.execute({
        sql: 'SELECT * FROM connector_clients WHERE connector_id = ? AND redirect_uri = ?',
        args: [connectorId, redirectUri],
      });
      const row = result.rows[0];
      return row ? openRow<T>(row, 'sealed', `client:${connectorId}`) : null;
    },

    async saveClient(connectorId: ConnectorId, redirectUri: string, client: unknown): Promise<void> {
      const { sealed, keyVersion } = seal(client, `client:${connectorId}`);
      await db.execute({
        sql: `INSERT OR REPLACE INTO connector_clients (connector_id, redirect_uri, sealed, key_version, created_at_ms)
              VALUES (?, ?, ?, ?, ?)`,
        args: [connectorId, redirectUri, sealed, keyVersion, Date.now()],
      });
    },

    async forgetClient(connectorId: ConnectorId): Promise<void> {
      await db.execute({ sql: 'DELETE FROM connector_clients WHERE connector_id = ?', args: [connectorId] });
    },
  };
}

export type ConnectorStore = ReturnType<typeof createConnectorStore>;
