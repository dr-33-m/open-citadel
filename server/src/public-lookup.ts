/**
 * Connecting only to public addresses.
 *
 * The check is made on the address actually connected to, at the moment of
 * connecting: a name can answer differently the second time it is asked, so a
 * lookup of our own followed by an ordinary fetch would check one address and
 * open another.
 */
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http, { type IncomingMessage } from 'node:http';
import https from 'node:https';
import { Readable } from 'node:stream';

import { isPublicAddress } from './web-page-text.js';

/** A DNS lookup that refuses to hand back a private address. */
export function publicLookup(
  hostname: string,
  options: object,
  callback: (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void,
): void {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '');
    const list = addresses as LookupAddress[];
    if (list.length === 0 || !list.every((a) => isPublicAddress(a.address))) {
      return callback(Object.assign(new Error(`${hostname} is not a public address`), { code: 'EPRIVATE' }), '');
    }
    const wantsAll = (options as { all?: boolean }).all === true;
    if (wantsAll) return callback(null, list);
    callback(null, list[0]!.address, list[0]!.family);
  });
}

/** Statuses a `Response` may not be given a body for. */
const NO_BODY = new Set([204, 205, 304]);

/**
 * One GET, redirects not followed, over `publicLookup`. A literal address is
 * never looked up, so the caller checks those itself.
 */
export function publicGet(url: URL, init: { headers: Record<string, string>; signal?: AbortSignal }): Promise<Response> {
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const answered = (incoming: IncomingMessage) => {
      const headers = new Headers();
      for (const name of ['content-type', 'location'] as const) {
        const value = incoming.headers[name];
        if (value) headers.set(name, value);
      }
      const status = incoming.statusCode ?? 502;
      const empty = NO_BODY.has(status);
      if (empty) incoming.resume();
      try {
        resolve(new Response(empty ? null : (Readable.toWeb(incoming) as ReadableStream<Uint8Array>), { status, headers }));
      } catch (error) {
        incoming.destroy();
        reject(error);
      }
    };
    client
      .get(url, { headers: { 'Accept-Encoding': 'identity', ...init.headers }, lookup: publicLookup as never, signal: init.signal }, answered)
      .on('error', reject);
  });
}
