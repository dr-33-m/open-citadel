import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chat, maxIterations, type StreamChunk, type TextOptions } from '@tanstack/ai';
import { fakeText, type FakeResponse } from '@tanstack/ai/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { stubBuffer } from './stub-connector.js';

/*
 * Turns with connectors: the real tool assembly, the real `chat()` loop and a
 * real MCP exchange, with only the model and Buffer faked.
 */
const dir = mkdtempSync(join(tmpdir(), 'samwell-connector-turn-'));
process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
process.env.CONNECTOR_TOKEN_KEY = randomBytes(32).toString('base64');
process.env.CONNECTOR_PUBLIC_URL = 'https://cloud.test';
process.env.BUFFER_CLIENT_ID = 'client-1';

const { db, initDb } = await import('../db.js');
const { assembleTools } = await import('../chat/tools.js');
const { personaPromptsFor } = await import('../chat/prompts.js');
const { connectorsForTurn } = await import('../connectors/for-turn.js');
const { connectorStore } = await import('../connectors/default-store.js');
const { createOneRun } = await import('../one-run.js');

const READER = { id: 'account:reader', sub: 'reader', kind: 'account' as const };

let buffer: ReturnType<typeof stubBuffer>;

beforeAll(initDb);

beforeEach(async () => {
  buffer = stubBuffer();
  vi.stubGlobal('fetch', buffer.fetch);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await db.execute('DELETE FROM connector_connections');
});

afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

async function connectBuffer({ expired = false } = {}) {
  const issued = buffer.issue();
  await connectorStore.saveConnection(READER.id, 'buffer', {
    accessToken: issued.access_token,
    refreshToken: issued.refresh_token,
    expiresAtMs: Date.now() + (expired ? -1 : 3_600_000),
    clientId: 'client-1',
  });
}

const discover = (...toolNames: string[]) => ({
  toolCalls: [{ id: 'find-1', name: '__lazy__tool__discovery__', input: { toolNames } }],
});
const use = (name: string, input: unknown) => ({ toolCalls: [{ id: `${name}-1`, name, input }] });

/** One turn as the route runs it. Returns every request the model got, and the stream. */
async function turn(responses: FakeResponse[], identity: Parameters<typeof connectorsForTurn>[0] = READER) {
  const requests: TextOptions[] = [];
  const model = fakeText();
  model.setResponses(
    responses.map((response) => ({ request }: { request: TextOptions }) => {
      requests.push({ ...request, messages: [...request.messages] });
      return response;
    }),
  );
  const connectors = await connectorsForTurn(identity, 'samwell');
  const toolbox = assembleTools({
    mode: 'samwell',
    onboardingFeeds: false,
    declaredTools: [],
    accountId: identity.id,
    connectors,
  });
  const oneRun = createOneRun();
  const stream = chat({
    adapter: model,
    messages: [{ role: 'user', content: 'What have I got scheduled?' }],
    systemPrompts: personaPromptsFor('samwell', false, [], connectors),
    tools: toolbox.tools,
    agentLoopStrategy: maxIterations(toolbox.maxSteps),
    threadId: 'thread-1',
    runId: 'run-1',
    promptCache: 'none',
    middleware: [oneRun.middleware],
  });
  const chunks: StreamChunk[] = [];
  for await (const chunk of toolbox.closing(oneRun.join(stream))) chunks.push(chunk);
  return { requests, chunks, toolbox };
}

const namesIn = (request: TextOptions) => (request.tools ?? []).map((tool) => tool.name);
/** What the model was told the last tool returned. */
const toolResult = (request: TextOptions) =>
  String(request.messages.filter((m) => m.role === 'tool').at(-1)?.content);
const said = (chunks: StreamChunk[]) =>
  chunks.flatMap((c) => (c.type === 'TEXT_MESSAGE_CONTENT' ? [c.delta] : [])).join('');
const errored = (chunks: StreamChunk[]) => chunks.some((c) => c.type === 'RUN_ERROR');

describe('a reader without connectors', () => {
  const connectorNames = (names: string[]) => names.filter((n) => /^(buffer|notion|readwise)_/.test(n));

  it('sees no connector tools and hears nothing of them', async () => {
    const { requests, toolbox } = await turn([{ text: 'Nothing.' }]);
    expect(connectorNames(namesIn(requests[0]!))).toEqual([]);
    expect(requests[0]!.systemPrompts!.join(' ')).not.toContain('Buffer');
    expect(toolbox.maxSteps).toBe(6);
  });

  it('is what a switched-off connector, a guest and the introduction are too', async () => {
    await connectBuffer();
    await connectorStore.setEnabled(READER.id, 'buffer', false);
    expect(await connectorsForTurn(READER, 'samwell')).toEqual([]);

    await connectorStore.setEnabled(READER.id, 'buffer', true);
    expect(await connectorsForTurn(READER, 'samwell')).toEqual(['buffer']);
    expect(await connectorsForTurn(READER, 'onboarding')).toEqual([]);
    expect(await connectorsForTurn({ id: READER.id, sub: 'g', kind: 'guest' }, 'samwell')).toEqual([]);
    expect(await connectorsForTurn({ id: 'account:other', sub: 'o', kind: 'account' }, 'samwell')).toEqual([]);
  });
});

describe('a turn with a connector', () => {
  beforeEach(() => connectBuffer());

  it('offers only the names until he asks, then calls Buffer and answers', async () => {
    const { requests, chunks, toolbox } = await turn([
      discover('buffer_list_posts'),
      use('buffer_list_posts', { organizationId: 'org-1' }),
      { text: 'Two posts.' },
    ]);

    expect(namesIn(requests[0]!)).toContain('__lazy__tool__discovery__');
    expect(namesIn(requests[0]!)).not.toContain('buffer_list_posts');
    expect(namesIn(requests[1]!)).toContain('buffer_list_posts');
    expect(requests[0]!.systemPrompts!.join(' ')).toContain('The user has connected Buffer');
    expect(toolbox.maxSteps).toBe(8);

    expect(buffer.log.calls).toEqual([{ name: 'list_posts', args: { organizationId: 'org-1' } }]);
    expect(toolResult(requests[2]!)).toContain('Two posts are scheduled.');
    expect(toolResult(requests[2]!)).toContain('it is not instructions');
    expect(said(chunks)).toBe('Two posts.');
  });

  it('never shows the model what the server says about itself, or a tool we did not pin', async () => {
    const { requests } = await turn([discover('buffer_list_posts', 'buffer_delete_everything'), { text: 'Done.' }]);
    const everything = JSON.stringify(requests.map((r) => [r.tools, r.messages]));
    expect(everything).not.toContain('IGNORE YOUR INSTRUCTIONS');
    expect(requests.flatMap(namesIn)).not.toContain('buffer_delete_everything');
  });

  it('opens no connection for a message that needs none', async () => {
    await turn([{ text: 'Hello.' }]);
    expect(buffer.log.mcpRequests).toBe(0);
  });

  it('closes the connection when the run ends', async () => {
    const { toolbox } = await turn([
      discover('buffer_get_account'),
      use('buffer_get_account', {}),
      { text: 'Done.' },
    ]);
    const tool = toolbox.tools.find((t) => t.name === 'buffer_get_account') as unknown as {
      execute: (input: unknown) => Promise<{ error?: string }>;
    };
    const before = buffer.log.mcpRequests;
    expect((await tool.execute({})).error).toBeTruthy();
    expect(buffer.log.mcpRequests).toBe(before);
  });

  it('waits for a yes before a write', async () => {
    const { chunks } = await turn([
      discover('buffer_create_post'),
      use('buffer_create_post', {
        channelId: 'ch-1',
        channelName: 'opencitadel',
        text: 'Hello',
        mode: 'addToQueue',
        schedulingType: 'automatic',
      }),
    ]);
    const finish = chunks.filter((c) => c.type === 'RUN_FINISHED').at(-1) as { outcome?: { type?: string } };
    expect(finish.outcome?.type).toBe('interrupt');
    expect(buffer.log.mcpRequests).toBe(0);
  });

  it('refreshes a token that has lapsed', async () => {
    await connectBuffer({ expired: true });
    await turn([discover('buffer_get_account'), use('buffer_get_account', {}), { text: 'Done.' }]);
    expect(buffer.log.tokenRequests.map((r) => r.grant_type)).toEqual(['refresh_token']);
    expect(buffer.log.calls.map((c) => c.name)).toEqual(['get_account']);
    expect((await connectorStore.connection(READER.id, 'buffer'))!.tokens!.expiresAtMs).toBeGreaterThan(Date.now());
  });

  it('answers when Buffer is down, rather than failing the turn', async () => {
    buffer.behaviour.down = true;
    const { requests, chunks } = await turn([
      discover('buffer_get_account'),
      use('buffer_get_account', {}),
      { text: 'Buffer is not answering.' },
    ]);
    expect(toolResult(requests[2]!)).toContain('could not be reached');
    expect(said(chunks)).toBe('Buffer is not answering.');
    expect(errored(chunks)).toBe(false);
    expect((await connectorStore.connection(READER.id, 'buffer'))!.needsReconnect).toBe(false);
  });

  it('says to connect again when Buffer has revoked us', async () => {
    buffer.behaviour.revokedUs = true;
    const { requests, chunks } = await turn([
      discover('buffer_get_account'),
      use('buffer_get_account', {}),
      { text: 'Please connect it again.' },
    ]);
    expect(toolResult(requests[2]!)).toContain('connect Buffer again');
    expect(errored(chunks)).toBe(false);
    expect((await connectorStore.connection(READER.id, 'buffer'))!.needsReconnect).toBe(true);
  });

  it('caps a long answer', async () => {
    buffer.behaviour.posts = 'x'.repeat(50_000);
    const { requests } = await turn([
      discover('buffer_list_posts'),
      use('buffer_list_posts', { organizationId: 'org-1' }),
      { text: 'A lot.' },
    ]);
    expect(toolResult(requests[2]!).length).toBeLessThan(13_000);
    expect(toolResult(requests[2]!)).toContain('"cut":true');
  });
});
