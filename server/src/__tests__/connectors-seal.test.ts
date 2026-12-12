import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { availableConnectors, clientName } from '../connectors/config.js';
import { open, readTokenKeys, seal } from '../connectors/seal.js';

const key = () => randomBytes(32).toString('base64');
const OLD = key();
const NEW = key();
const TOKENS = { accessToken: 'secret-access', refreshToken: 'secret-refresh', clientId: 'c' };

afterEach(() => vi.unstubAllEnvs());

describe('sealing a token', () => {
  it('opens what it sealed, and shows none of it', () => {
    vi.stubEnv('CONNECTOR_TOKEN_KEY', OLD);
    const sealed = seal(TOKENS, 'buffer:account:a');
    expect(Buffer.from(sealed.sealed, 'base64').toString('latin1')).not.toContain('secret');
    expect(sealed.keyVersion).toBe(1);
    expect(open(sealed, 'buffer:account:a')).toEqual(TOKENS);
  });

  it('never seals the same thing the same way twice', () => {
    vi.stubEnv('CONNECTOR_TOKEN_KEY', OLD);
    expect(seal(TOKENS, 'x').sealed).not.toBe(seal(TOKENS, 'x').sealed);
  });

  it('will not open on another account, under another key, or once altered', () => {
    vi.stubEnv('CONNECTOR_TOKEN_KEY', OLD);
    const sealed = seal(TOKENS, 'buffer:account:a');
    expect(() => open(sealed, 'buffer:account:b')).toThrow();

    const bytes = Buffer.from(sealed.sealed, 'base64');
    bytes[bytes.length - 1]! ^= 1;
    expect(() => open({ ...sealed, sealed: bytes.toString('base64') }, 'buffer:account:a')).toThrow();

    vi.stubEnv('CONNECTOR_TOKEN_KEY', NEW);
    expect(() => open(sealed, 'buffer:account:a')).toThrow();
  });

  it('keeps opening the old key after a new one is put in front of it', () => {
    vi.stubEnv('CONNECTOR_TOKEN_KEY', OLD);
    const before = seal(TOKENS, 'x');
    vi.stubEnv('CONNECTOR_TOKEN_KEY', `2:${NEW},1:${OLD}`);
    expect(open(before, 'x')).toEqual(TOKENS);
    expect(seal(TOKENS, 'x').keyVersion).toBe(2);
  });

  it('reads nothing from a key that is missing or too short', () => {
    expect(readTokenKeys({})).toBeNull();
    expect(readTokenKeys({ CONNECTOR_TOKEN_KEY: Buffer.from('short').toString('base64') })).toBeNull();
    expect(readTokenKeys({ CONNECTOR_TOKEN_KEY: `2:${NEW},broken` })).toBeNull();
  });
});

describe('the name we register under', () => {
  it('is Open Citadel, or what the deployment says, kept short and plain', () => {
    expect(clientName({})).toBe('Open Citadel');
    expect(clientName({ CONNECTOR_CLIENT_NAME: '   ' })).toBe('Open Citadel');
    expect(clientName({ CONNECTOR_CLIENT_NAME: 'Open Citadel (preview)' })).toBe('Open Citadel (preview)');
    expect(clientName({ CONNECTOR_CLIENT_NAME: 'Open <b>Citadel</b>\n(preview)' })).toBe('Open bCitadelb(preview)');
    expect(clientName({ CONNECTOR_CLIENT_NAME: 'x'.repeat(200) })).toHaveLength(60);
  });
});

describe('what a deployment offers', () => {
  const base = { CONNECTOR_TOKEN_KEY: OLD, CONNECTOR_PUBLIC_URL: 'https://cloud.test' };

  it('offers nothing without a key and a public address', () => {
    expect(availableConnectors({})).toEqual([]);
    expect(availableConnectors({ CONNECTOR_TOKEN_KEY: OLD })).toEqual([]);
    expect(availableConnectors({ CONNECTOR_PUBLIC_URL: 'https://cloud.test' })).toEqual([]);
  });

  it('offers Notion and Readwise once it has both, since each registers itself', () => {
    expect(availableConnectors(base)).toEqual(['notion', 'readwise']);
  });

  it('offers Buffer only with a client made by hand in Buffer', () => {
    expect(availableConnectors({ ...base, BUFFER_CLIENT_ID: '  ' })).toEqual(['notion', 'readwise']);
    expect(availableConnectors({ ...base, BUFFER_CLIENT_ID: 'abc' })).toEqual(['buffer', 'notion', 'readwise']);
  });

  it('no longer knows Google Calendar', () => {
    expect(availableConnectors({ ...base, GOOGLE_CALENDAR_CLIENT_ID: 'id', GOOGLE_CALENDAR_CLIENT_SECRET: 's' })).toEqual([
      'notion',
      'readwise',
    ]);
  });
});
