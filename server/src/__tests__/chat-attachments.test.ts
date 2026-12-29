import { MAX_IMAGE_BYTES, inlineImagePart, type AttachmentRefusal } from 'samwell-shared';
import { describe, expect, it, vi } from 'vitest';

/*
 * What the chat routes refuse, through the routes themselves. A refused
 * request never reaches a model, so nothing past the check is set up.
 */
vi.hoisted(() => {
  process.env.DATABASE_URL = 'file::memory:';
  process.env.OPENROUTER_API_KEY = 'test-key';
});
vi.mock('../identity.js', () => ({ readIdentity: async () => ({ id: 'reader', sub: 'reader', kind: 'account' }) }));
vi.mock('../db.js', async (original) => ({
  ...(await original<typeof import('../db.js')>()),
  claimOnboardingTurn: async () => ({ open: true }),
}));

const { chatRoutes } = await import('../chat/route.js');
const { onboardingRoutes } = await import('../onboarding.js');

const bytes = (size: number) => {
  const buffer = Buffer.alloc(size);
  Buffer.from([0xff, 0xd8, 0xff]).copy(buffer);
  return buffer.toString('base64');
};
const photo = inlineImagePart(bytes(64), 'image/jpeg');
const userTurn = (...parts: unknown[]) => ({ id: 'u', role: 'user', content: [{ type: 'text', text: 'Look.' }, ...parts] });

const body = (messages: unknown[], forwardedProps: Record<string, unknown> = { mode: 'samwell' }) =>
  JSON.stringify({ threadId: 't', runId: 'r', tools: [], context: [], messages, forwardedProps });

async function refusal(response: Response) {
  expect(response.status).toBe(400);
  const json = (await response.json()) as { error: string; reason: AttachmentRefusal };
  expect(json.error).toBe('attachment_refused');
  return json.reason;
}

const chat = (messages: unknown[], props?: Record<string, unknown>) =>
  chatRoutes.request('/http', { method: 'POST', body: body(messages, props) });

describe('/chat/http refuses', () => {
  const cases: [string, unknown[], AttachmentRefusal][] = [
    ['five images in a message', [userTurn(photo, photo, photo, photo, photo)], 'too_many_images'],
    ['images in three turns', [userTurn(photo), userTurn(photo), userTurn(photo)], 'too_many_image_turns'],
    ['an image over the size limit', [userTurn(inlineImagePart(bytes(MAX_IMAGE_BYTES + 1), 'image/jpeg'))], 'image_too_large'],
    ['a gif', [userTurn({ type: 'image', source: { type: 'data', value: 'R0lGODlh', mimeType: 'image/gif' } })], 'image_type'],
    ['an image by its address', [userTurn({ type: 'image', source: { type: 'url', value: 'https://example.com/a.jpg' } })], 'image_data'],
    ['a document', [userTurn({ type: 'document', source: { type: 'data', value: 'JVBERi0', mimeType: 'application/pdf' } })], 'unsupported_attachment'],
  ];

  it.each(cases)('%s', async (_name, messages, reason) => {
    expect(await refusal(await chat(messages))).toBe(reason);
  });

  it('an image tucked into a tool result’s metadata', async () => {
    const gif = { type: 'image', source: { type: 'data', value: 'R0lGODlh', mimeType: 'image/gif' } };
    const messages = [
      userTurn(),
      { id: 'a', role: 'assistant', toolCalls: [{ id: 'c1', type: 'function', function: { name: 'x', arguments: '{}' } }] },
      { id: 'tool-c1', role: 'tool', toolCallId: 'c1', content: 'ok', metadata: { tanstack: { toolResult: { content: [gif] } } } },
    ];
    expect(await refusal(await chat(messages))).toBe('image_type');
  });

  it('any image in the introduction', async () => {
    expect(await refusal(await chat([userTurn(photo)], { mode: 'onboarding' }))).toBe('unsupported_attachment');
  });
});

describe('/onboarding/chat refuses', () => {
  it('any image', async () => {
    const response = await onboardingRoutes.request('/chat', { method: 'POST', body: body([userTurn(photo)], {}) });
    expect(await refusal(response)).toBe('unsupported_attachment');
  });
});
