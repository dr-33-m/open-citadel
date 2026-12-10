import { describe, expect, it, vi } from 'vitest';

/*
 * The size limit on `/chat/http`, through the route itself. Nothing past it is
 * needed: a request that is let through stops at the identity check, which is
 * faked to refuse, so a 401 here means "the body was read".
 */
vi.hoisted(() => {
  process.env.DATABASE_URL = 'file::memory:';
  process.env.OPENROUTER_API_KEY = 'test-key';
});
vi.mock('../identity.js', async () => {
  const { HTTPException } = await import('hono/http-exception');
  return {
    readIdentity: async () => {
      throw new HTTPException(401);
    },
  };
});

const { chatRoutes } = await import('../chat/route.js');
const { MAX_CHAT_BODY_BYTES } = await import('../chat/request.js');

const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  chatRoutes.request('/http', { method: 'POST', body, headers, duplex: 'half' } as RequestInit);

describe('the size limit on /chat/http', () => {
  it('is 8 MB', () => {
    expect(MAX_CHAT_BODY_BYTES).toBe(8 * 1024 * 1024);
  });

  it('lets a request of exactly that size through', async () => {
    const body = 'x'.repeat(MAX_CHAT_BODY_BYTES);
    expect((await post(body, { 'content-length': String(body.length) })).status).toBe(401);
  });

  it('refuses one byte more, by its declared length', async () => {
    const body = 'x'.repeat(MAX_CHAT_BODY_BYTES + 1);
    const response = await post(body, { 'content-length': String(body.length) });
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'request_too_large', limit: MAX_CHAT_BODY_BYTES });
  });

  it('refuses one that does not say how long it is', async () => {
    const megabyte = new Uint8Array(1024 * 1024);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ < 9) controller.enqueue(megabyte);
        else controller.close();
      },
    });
    expect((await post(body)).status).toBe(413);
  });
});
