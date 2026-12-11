/**
 * Sealing what a provider gave us before it goes in the database.
 *
 * AES-256-GCM under a key that lives in the environment and never in the
 * database, so a copy of the database alone opens nothing. Each seal is bound
 * to a context (the connector and the account), so a row copied onto another
 * account does not open either.
 *
 * `CONNECTOR_TOKEN_KEY` is 32 random bytes in base64
 * (`openssl rand -base64 32`), which is key version 1. To rotate, list the new
 * one first: `2:<new>,1:<old>`. The first seals; every one listed can open.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export interface TokenKeys {
  current: number;
  byVersion: Map<number, Buffer>;
}

export interface Sealed {
  sealed: string;
  keyVersion: number;
}

/** Null when unset or unreadable, which turns connectors off rather than sealing with a weak key. */
export function readTokenKeys(env: Record<string, string | undefined> = process.env): TokenKeys | null {
  const raw = env.CONNECTOR_TOKEN_KEY?.trim();
  if (!raw) return null;

  const byVersion = new Map<number, Buffer>();
  let current: number | null = null;
  for (const entry of raw.split(',')) {
    const [first, second] = entry.trim().split(':');
    const version = second === undefined ? 1 : Number(first);
    const key = Buffer.from(second ?? first ?? '', 'base64');
    if (!Number.isInteger(version) || version < 1 || key.length !== KEY_BYTES) return null;
    byVersion.set(version, key);
    current ??= version;
  }
  return current === null ? null : { current, byVersion };
}

function requireKeys(): TokenKeys {
  const keys = readTokenKeys();
  if (!keys) throw new Error('CONNECTOR_TOKEN_KEY is not configured (needs 32 bytes, base64).');
  return keys;
}

export function seal(value: unknown, context: string): Sealed {
  const { current, byVersion } = requireKeys();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, byVersion.get(current)!, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(context, 'utf8'));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return { sealed: Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64'), keyVersion: current };
}

/** Throws on the wrong key, the wrong context, or anything altered. */
export function open<T>({ sealed, keyVersion }: Sealed, context: string): T {
  const key = requireKeys().byVersion.get(keyVersion);
  if (!key) throw new Error(`No key of version ${keyVersion} in CONNECTOR_TOKEN_KEY.`);
  const bytes = Buffer.from(sealed, 'base64');
  const decipher = createDecipheriv(ALGORITHM, key, bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(context, 'utf8'));
  decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  const body = Buffer.concat([decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]);
  return JSON.parse(body.toString('utf8')) as T;
}
