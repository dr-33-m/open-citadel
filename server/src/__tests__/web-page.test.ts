import { describe, expect, it, vi } from 'vitest';

import { publicGet } from '../public-lookup';
import { readWebPage } from '../web-page';
import { isPublicAddress, pageKey, pageText, readablePageUrl } from '../web-page-text';

const PAGE = 'https://example.com/about';
const allowed = new Set([pageKey(new URL(PAGE))]);
const publicHost = async () => ['93.184.216.34'];
const html = (body: string, init: ResponseInit = {}) =>
  new Response(body, { headers: { 'content-type': 'text/html' }, ...init });

describe('isPublicAddress', () => {
  it.each(['127.0.0.1', '10.0.0.8', '172.16.4.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fe80::1', 'fc00::1', 'fd12::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a9fe:a9fe', '2002:7f00:1::', 'not-an-address'])(
    'refuses %s',
    (address) => expect(isPublicAddress(address)).toBe(false),
  );
  it.each(['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700:4700::1111', '::ffff:93.184.216.34'])(
    'allows %s',
    (address) => expect(isPublicAddress(address)).toBe(true),
  );
});

describe('readablePageUrl', () => {
  it.each(['file:///etc/passwd', 'ftp://example.com', 'https://a:b@example.com', 'http://example.com:8080', 'nonsense'])(
    'refuses %s',
    (raw) => expect(readablePageUrl(raw)).toBeNull(),
  );
  it('takes an ordinary page', () => expect(readablePageUrl(PAGE)?.href).toBe(PAGE));
});

describe('pageText', () => {
  it('keeps the words and drops what is not read', () => {
    const { title, text, cut } = pageText(
      '<html><head><title>A &amp; B</title><script>evil()</script></head><body><nav>Menu</nav><p>Hello&nbsp;there</p><p>Next</p></body></html>',
      100,
    );
    expect(title).toBe('A & B');
    expect(text).toBe('Hello there\nNext');
    expect(cut).toBe(false);
  });
  it('reads the same page the same way as before', () => {
    const { text } = pageText(
      '<!-- note --><div>One <b>two</b><br>three</div><script>x()</script><style>p{}</style><ul><li>a</li><li>b</li></ul><svg><path/></svg>',
      200,
    );
    expect(text).toBe('One two \nthree\na\nb');
  });
  it('treats a script that never closes as ordinary markup, and keeps a < that no > follows', () => {
    expect(pageText('<p>kept</p><script>never closed', 50).text).toBe('kept\nnever closed');
    expect(pageText('so 1 < 2 it is', 50).text).toBe('so 1 < 2 it is');
  });
  it('says when it stopped early', () => {
    const { text, cut } = pageText(`<p>${'word '.repeat(50)}</p>`, 20);
    expect(text).toHaveLength(20);
    expect(cut).toBe(true);
  });
});

describe('readWebPage', () => {
  it('reads a page a search returned', async () => {
    const request = vi.fn(async () => html('<title>About</title><p>She ran a clinic.</p>')) as unknown as typeof publicGet;
    const out = await readWebPage(PAGE, { allowed, resolve: publicHost, request });
    expect(out).toMatchObject({ title: 'About', text: 'She ran a clinic.', cut: false });
    expect(out.error).toBeUndefined();
  });

  it('never fetches an address the search did not return', async () => {
    const request = vi.fn() as unknown as typeof publicGet;
    const out = await readWebPage('https://example.com/other', { allowed, resolve: publicHost, request });
    expect(out.error).toBe('only_pages_from_your_search_can_be_read');
    expect(request).not.toHaveBeenCalled();
  });

  it('never fetches a host that resolves to a private address', async () => {
    const request = vi.fn() as unknown as typeof publicGet;
    const out = await readWebPage(PAGE, { allowed, resolve: async () => ['93.184.216.34', '10.0.0.1'], request });
    expect(out.error).toBe('page_not_reachable');
    expect(request).not.toHaveBeenCalled();
  });

  it('checks where a redirect goes before following it', async () => {
    const request = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: 'http://metadata.internal/latest' } }),
    ) as unknown as typeof publicGet;
    const resolve = async (host: string) => (host === 'metadata.internal' ? ['169.254.169.254'] : ['93.184.216.34']);
    const out = await readWebPage(PAGE, { allowed, resolve, request });
    expect(out.error).toBe('page_not_reachable');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('gives up on a chain of redirects', async () => {
    const request = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: PAGE } }),
    ) as unknown as typeof publicGet;
    expect((await readWebPage(PAGE, { allowed, resolve: publicHost, request })).error).toBe('page_not_reachable');
    expect(request).toHaveBeenCalledTimes(4);
  });

  it('refuses what is not a page', async () => {
    const request = vi.fn(
      async () => new Response('%PDF', { headers: { 'content-type': 'application/pdf' } }),
    ) as unknown as typeof publicGet;
    expect((await readWebPage(PAGE, { allowed, resolve: publicHost, request })).error).toBe('not_a_web_page');
  });

  it('turns a failed fetch into something he can say', async () => {
    const request = vi.fn(async () => {
      throw new Error('boom');
    }) as unknown as typeof publicGet;
    expect((await readWebPage(PAGE, { allowed, resolve: publicHost, request })).error).toBe('page_not_reachable');
  });
});

/*
 * A hostile page costs this server one thread, for everybody, so what is tested
 * is that none of the shapes that made a pattern run from each opening to the
 * end of the page takes more than a moment.
 */
describe('pageText on a page built to be slow', () => {
  const shapes: [string, string][] = [
    ['an opening with no end', '<'.repeat(400_000)],
    ['comments that never close', '<!--'.repeat(100_000)],
    ['scripts that never close', '<script>'.repeat(60_000)],
    ['titles that never close', '<title>'.repeat(60_000)],
    ['tags with long names', '<aaaaaaaaaaaaaaaaaaaaaaaa '.repeat(60_000)],
    ['entities with no end', '&amp'.repeat(200_000)],
  ];
  it.each(shapes)('does not stall on %s', (_name, html) => {
    const started = Date.now();
    pageText(`<p>start</p>${html}<p>end</p>`, 12_000);
    expect(Date.now() - started).toBeLessThan(1_500);
  });
});

describe('publicGet', () => {
  it('refuses a name whose address is private at the moment of connecting', async () => {
    // Resolves to 127.0.0.1 with no DNS server asked.
    await expect(publicGet(new URL('http://localhost:9/'), { headers: {} })).rejects.toThrow('not a public address');
  });
});
