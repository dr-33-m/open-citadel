/**
 * The connectors' tables, in raw SQL like the rest of this database, and how a
 * row's sealed column is opened.
 */
import type { Row } from '@libsql/client';

import { open } from './seal.js';

export const DDL = [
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

/** What a row's secret is sealed to, so it only opens as that account's. */
export const contextOf = (connectorId: string, accountId: string) => `connector:${connectorId}:${accountId}`;

/** The row's secret, or null if no key we hold opens it. */
export function openRow<T>(row: Row, column: string, context: string): T | null {
  try {
    return open<T>({ sealed: String(row[column]), keyVersion: Number(row.key_version) }, context);
  } catch (error) {
    // The message names the fault, never the content.
    console.error(`[Connectors] A sealed row would not open: ${error instanceof Error ? error.message : 'unknown'}`);
    return null;
  }
}
