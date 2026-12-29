import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chat, maxIterations, type ModelMessage, type StreamChunk, type TextOptions } from '@tanstack/ai';
import { fakeText, type FakeResponse } from '@tanstack/ai/testing';
import { afterAll, describe, expect, it } from 'vitest';

/*
 * Turns with his tools loaded as he needs them: the real tool assembly and the
 * real `chat()` loop, with only the model faked.
 */
const dir = mkdtempSync(join(tmpdir(), 'samwell-lazy-tools-'));
process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;

const { db } = await import('../db.js');
const { assembleTools } = await import('../chat/tools.js');
const { ALWAYS_LOADED_TOOLS, LAZY_TOOLS_CONFIG } = await import('../chat/lazy-tools.js');
const { clientToolDefinitionsFor } = await import('../offered-tools.js');

const DISCOVERY = '__lazy__tool__discovery__';

/** Every tool, as a current build declares them. */
const DECLARED = clientToolDefinitionsFor('samwell').map(({ name }) => ({ name }));

afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const toolboxFor = (mode: 'samwell' | 'onboarding' = 'samwell') =>
  assembleTools({ mode, onboardingFeeds: false, declaredTools: DECLARED, accountId: 'account:reader', connectors: [] });

/** One request as the route runs it. Returns every request the model got, and the stream. */
async function turn(responses: FakeResponse[], messages: ModelMessage[] = [{ role: 'user', content: 'Hello' }]) {
  const requests: TextOptions[] = [];
  const model = fakeText();
  model.setResponses(
    responses.map((response) => ({ request }: { request: TextOptions }) => {
      requests.push({ ...request, messages: [...request.messages] });
      return response;
    }),
  );
  const toolbox = toolboxFor();
  const stream = chat({
    adapter: model,
    messages,
    tools: toolbox.tools,
    lazyToolsConfig: LAZY_TOOLS_CONFIG,
    agentLoopStrategy: maxIterations(toolbox.maxSteps),
    threadId: 'thread-1',
    runId: 'run-1',
    promptCache: 'none',
  });
  const chunks: StreamChunk[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  return { requests, chunks };
}

const namesIn = (request: TextOptions) => (request.tools ?? []).map((tool) => tool.name);
const calls = (name: string, input: unknown) => ({ toolCalls: [{ id: `${name}-1`, name, input }] });
const discover = (...toolNames: string[]) => calls(DISCOVERY, { toolNames });
const outcome = (chunks: StreamChunk[]) =>
  (chunks.filter((c) => c.type === 'RUN_FINISHED').at(-1) as { outcome?: { type?: string } }).outcome?.type;

describe('tools loaded as he needs them', () => {
  it('sends the everyday tools, and only names for the rest', async () => {
    const { requests } = await turn([{ text: 'Hello.' }]);
    const sent = namesIn(requests[0]!);
    expect(sent.sort()).toEqual([...ALWAYS_LOADED_TOOLS, DISCOVERY].sort());

    const catalogue = requests[0]!.tools!.find((tool) => tool.name === DISCOVERY)!.description;
    expect(catalogue).toContain('create_collection');
    expect(catalogue).toContain('propose_goal');
  });

  it('gives him a tool when he asks, and hands the call to the device', async () => {
    const { requests, chunks } = await turn([discover('create_collection'), calls('create_collection', { name: 'Trades' })]);
    expect(namesIn(requests[1]!)).toContain('create_collection');
    // The model is not asked again: the device runs it and sends the result back.
    expect(requests).toHaveLength(2);
    expect(chunks.some((c) => c.type === 'RUN_ERROR')).toBe(false);
    expect(chunks.some((c) => c.type === 'TOOL_CALL_START' && (c as { toolCallName?: string }).toolCallName === 'create_collection')).toBe(true);
  });

  it('still asks before a tool that needs their OK', async () => {
    const { chunks } = await turn([discover('delete_collection'), calls('delete_collection', { collection_name: 'Trades' })]);
    expect(outcome(chunks)).toBe('interrupt');
  });

  it('keeps a tool loaded on the requests that follow in the same turn', async () => {
    const { requests } = await turn(
      [{ text: 'Done.' }],
      [
        { role: 'user', content: 'Make a collection' },
        {
          role: 'assistant',
          content: null,
          toolCalls: [{ id: 'find-1', type: 'function', function: { name: DISCOVERY, arguments: '{"toolNames":["create_collection"]}' } }],
        },
        { role: 'tool', toolCallId: 'find-1', content: JSON.stringify({ tools: [{ name: 'create_collection' }] }) },
      ],
    );
    expect(namesIn(requests[0]!)).toContain('create_collection');
  });

  it('sends the introduction all of its few tools', () => {
    expect(toolboxFor('onboarding').tools.some((tool) => (tool as { lazy?: boolean }).lazy)).toBe(false);
  });

  it('keeps loaded only tools that exist', () => {
    const all = toolboxFor().tools.map((tool) => tool.name);
    for (const name of ALWAYS_LOADED_TOOLS) expect(all).toContain(name);
  });
});
