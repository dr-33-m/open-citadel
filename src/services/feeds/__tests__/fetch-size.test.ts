import { afterEach, expect, it, vi } from 'vitest';

vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.7.0' } } }));

const { fetchFeed, fetchPage } = await import('@/services/feeds/fetch');
const answer = (body: string, headers: Record<string, string> = {}) =>
  vi.stubGlobal('fetch', async () => new Response(body, { headers }));

afterEach(() => vi.unstubAllGlobals());

it('reads a feed of an ordinary size', async () => {
  answer('<rss/>', { etag: 'v1' });
  expect(await fetchFeed('https://a.test/feed')).toMatchObject({ status: 'ok', xml: '<rss/>', validator: 'v1' });
});

it('does not read a body that says it is enormous', async () => {
  answer('<rss/>', { 'content-length': '900000000' });
  await expect(fetchFeed('https://a.test/feed')).rejects.toThrow('too large');
});

it('refuses one that turns out to be', async () => {
  answer('x'.repeat(15_000_001));
  await expect(fetchPage('https://a.test/')).rejects.toThrow('too large');
});
