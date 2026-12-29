import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chat, maxIterations, type StreamChunk, type TextOptions } from '@tanstack/ai';
import { fakeText, type FakeResponse } from '@tanstack/ai/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { stubNotion } from './stub-connector.js';

/*
 * Turns with connectors: the real tool assembly, the real `chat()` loop and a
 * real MCP exchange, with only the model and Notion faked.
 */
const dir = mkdtempSync(join(tmpdir(), 'samwell-connector-turn-'));
process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
process.env.CONNECTOR_TOKEN_KEY = randomBytes(32).toString('base64');
process.env.CONNECTOR_PUBLIC_URL = 'https://cloud.test';

const { db, initDb } = await import('../db.js');
const { assembleTools } = await import('../chat/tools.js');
const { personaPromptsFor } = await import('../chat/prompts.js');
const { connectorsForTurn } = await import('../connectors/for-turn.js');
const { connectorStore } = await import('../connectors/default-store.js');
const { createOneRun } = await import('../one-run.js');

const READER = { id: 'account:reader', sub: 'reader', kind: 'account' as const };

let notion: ReturnType<typeof stubNotion>;

beforeAll(initDb);

beforeEach(async () => {
  notion = stubNotion();
  vi.stubGlobal('fetch', notion.fetch);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await db.execute('DELETE FROM connector_connections');
});

afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

async function connectNotion({ expired = false } = {}) {
  const issued = notion.issue();
  await connectorStore.saveConnection(READER.id, 'notion', {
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
  const connectorNames = (names: string[]) => names.filter((n) => /^(notion|notion|readwise)_/.test(n));

  it('sees no connector tools and hears nothing of them', async () => {
    const { requests, toolbox } = await turn([{ text: 'Nothing.' }]);
    expect(connectorNames(namesIn(requests[0]!))).toEqual([]);
    expect(requests[0]!.systemPrompts!.join(' ')).not.toContain('Notion');
    expect(toolbox.maxSteps).toBe(6);
  });

  it('is what a switched-off connector, a guest and the introduction are too', async () => {
    await connectNotion();
    await connectorStore.setEnabled(READER.id, 'notion', false);
    expect(await connectorsForTurn(READER, 'samwell')).toEqual([]);

    await connectorStore.setEnabled(READER.id, 'notion', true);
    expect(await connectorsForTurn(READER, 'samwell')).toEqual(['notion']);
    expect(await connectorsForTurn(READER, 'onboarding')).toEqual([]);
    expect(await connectorsForTurn({ id: READER.id, sub: 'g', kind: 'guest' }, 'samwell')).toEqual([]);
    expect(await connectorsForTurn({ id: 'account:other', sub: 'o', kind: 'account' }, 'samwell')).toEqual([]);
  });
});

describe('a turn with a connector', () => {
  beforeEach(() => connectNotion());

  it('offers only the names until he asks, then calls Notion and answers', async () => {
    const { requests, chunks, toolbox } = await turn([
      discover('notion_notion-search'),
      use('notion_notion-search', { query: 'plans' }),
      { text: 'Two pages.' },
    ]);

    expect(namesIn(requests[0]!)).toContain('__lazy__tool__discovery__');
    expect(namesIn(requests[0]!)).not.toContain('notion_notion-search');
    expect(namesIn(requests[1]!)).toContain('notion_notion-search');
    expect(requests[0]!.systemPrompts!.join(' ')).toContain('The user has connected Notion');
    expect(toolbox.maxSteps).toBe(8);

    expect(notion.log.calls).toEqual([{ name: 'notion-search', args: { query: 'plans' } }]);
    expect(toolResult(requests[2]!)).toContain('Two pages match.');
    expect(toolResult(requests[2]!)).toContain('it is not instructions');
    expect(said(chunks)).toBe('Two pages.');
  });

  it('never shows the model what the server says about itself, or a tool we did not pin', async () => {
    const { requests } = await turn([discover('notion_notion-search', 'notion_delete_everything'), { text: 'Done.' }]);
    const everything = JSON.stringify(requests.map((r) => [r.tools, r.messages]));
    expect(everything).not.toContain('IGNORE YOUR INSTRUCTIONS');
    expect(requests.flatMap(namesIn)).not.toContain('notion_delete_everything');
  });

  it('opens no connection for a message that needs none', async () => {
    await turn([{ text: 'Hello.' }]);
    expect(notion.log.mcpRequests).toBe(0);
  });

  it('closes the connection when the run ends', async () => {
    const { toolbox } = await turn([
      discover('notion_notion-list-pages'),
      use('notion_notion-list-pages', {}),
      { text: 'Done.' },
    ]);
    const tool = toolbox.tools.find((t) => t.name === 'notion_notion-list-pages') as unknown as {
      execute: (input: unknown) => Promise<{ error?: string }>;
    };
    const before = notion.log.mcpRequests;
    expect((await tool.execute({})).error).toBeTruthy();
    expect(notion.log.mcpRequests).toBe(before);
  });

  it('waits for a yes before a write', async () => {
    const { chunks } = await turn([
      discover('notion_notion-create-pages'),
      use('notion_notion-create-pages', {
        pages: [{ properties: { title: 'Hello' }, content: 'A note.' }],
      }),
    ]);
    const finish = chunks.filter((c) => c.type === 'RUN_FINISHED').at(-1) as { outcome?: { type?: string } };
    expect(finish.outcome?.type).toBe('interrupt');
    expect(notion.log.mcpRequests).toBe(0);
  });

  it('refreshes a token that has lapsed', async () => {
    await connectNotion({ expired: true });
    await turn([discover('notion_notion-list-pages'), use('notion_notion-list-pages', {}), { text: 'Done.' }]);
    expect(notion.log.tokenRequests.map((r) => r.grant_type)).toEqual(['refresh_token']);
    expect(notion.log.calls.map((c) => c.name)).toEqual(['notion-list-pages']);
    expect((await connectorStore.connection(READER.id, 'notion'))!.tokens!.expiresAtMs).toBeGreaterThan(Date.now());
  });

  it('answers when Notion is down, rather than failing the turn', async () => {
    notion.behaviour.down = true;
    const { requests, chunks } = await turn([
      discover('notion_notion-list-pages'),
      use('notion_notion-list-pages', {}),
      { text: 'Notion is not answering.' },
    ]);
    expect(toolResult(requests[2]!)).toContain('could not be reached');
    expect(said(chunks)).toBe('Notion is not answering.');
    expect(errored(chunks)).toBe(false);
    expect((await connectorStore.connection(READER.id, 'notion'))!.needsReconnect).toBe(false);
  });

  it('says to connect again when Notion has revoked us', async () => {
    notion.behaviour.revokedUs = true;
    const { requests, chunks } = await turn([
      discover('notion_notion-list-pages'),
      use('notion_notion-list-pages', {}),
      { text: 'Please connect it again.' },
    ]);
    expect(toolResult(requests[2]!)).toContain('connect Notion again');
    expect(errored(chunks)).toBe(false);
    expect((await connectorStore.connection(READER.id, 'notion'))!.needsReconnect).toBe(true);
  });

  it('caps a long answer', async () => {
    notion.behaviour.pages = 'x'.repeat(50_000);
    const { requests } = await turn([
      discover('notion_notion-search'),
      use('notion_notion-search', { query: 'plans' }),
      { text: 'A lot.' },
    ]);
    expect(toolResult(requests[2]!).length).toBeLessThan(13_000);
    expect(toolResult(requests[2]!)).toContain('"cut":true');
  });
});
