import { MAX_IMAGE_BYTES, MAX_IMAGES_PER_MESSAGE, inlineImagePart } from 'samwell-shared';
import { describe, expect, it, vi } from 'vitest';

/*
 * The size limits on `/chat/http` and `/onboarding/chat`, through the routes
 * themselves. Nothing past them is needed: a request that is let through stops
 * at the identity check, which is faked to refuse, so a 401 here means "the
 * body was read".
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
const { onboardingRoutes } = await import('../onboarding.js');
const { MAX_CHAT_BODY_BYTES } = await import('../chat/request.js');
const { MAX_CONVERSATION_TEXT_BYTES } = await import('../run-request.js');

const routes = [
  { name: '/chat/http', app: chatRoutes, path: '/http', limit: MAX_CHAT_BODY_BYTES },
  { name: '/onboarding/chat', app: onboardingRoutes, path: '/chat', limit: MAX_CONVERSATION_TEXT_BYTES },
];

describe.each(routes)('the size limit on $name', ({ app, path, limit }) => {
  const post = (body: BodyInit, headers: Record<string, string> = {}) =>
    app.request(path, { method: 'POST', body, headers, duplex: 'half' } as RequestInit);

  it('lets a request of exactly that size through', async () => {
    const body = 'x'.repeat(limit);
    expect((await post(body, { 'content-length': String(body.length) })).status).toBe(401);
  });

  it('refuses one byte more, by its declared length', async () => {
    const body = 'x'.repeat(limit + 1);
    const response = await post(body, { 'content-length': String(body.length) });
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'request_too_large', limit });
  });

  it('refuses one that does not say how long it is', async () => {
    const megabyte = new Uint8Array(1024 * 1024);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ <= limit / megabyte.length) controller.enqueue(megabyte);
        else controller.close();
      },
    });
    expect((await post(body)).status).toBe(413);
  });
});

describe('a full load of images', () => {
  it('fits: four of the largest in each of the two latest turns, with a long conversation of words', async () => {
    const bytes = Buffer.alloc(MAX_IMAGE_BYTES);
    Buffer.from([0xff, 0xd8, 0xff]).copy(bytes);
    const photo = inlineImagePart(bytes.toString('base64'), 'image/jpeg');
    const turn = (id: string) => ({
      id,
      role: 'user',
      content: [{ type: 'text', text: 'Look.' }, ...Array.from({ length: MAX_IMAGES_PER_MESSAGE }, () => photo)],
    });
    // 2 MB of words, which is far more than compaction lets a model see.
    const words = { id: 'long', role: 'assistant', content: 'word '.repeat(400_000) };
    const body = JSON.stringify({ threadId: 't', runId: 'r', tools: [], context: [], messages: [turn('a'), words, turn('b')] });

    expect(body.length).toBeGreaterThan(16 * 1024 * 1024);
    expect(body.length).toBeLessThanOrEqual(MAX_CHAT_BODY_BYTES);
    const response = await chatRoutes.request('/http', {
      method: 'POST',
      body,
      headers: { 'content-length': String(body.length) },
    });
    expect(response.status).toBe(401);
  });
});
