/**
 * What the app's `ChatClient` makes of the cloud's stream.
 *
 * The unit tests in `one-run.test.ts` say what the stream looks like; this
 * says what a real `ChatClient` does with it: a server tool's step and the
 * answer after it end as one turn, with no continuation of the client's own;
 * a device tool is run and answered; an approval, either way, reaches the end.
 */
import { ChatClient, clientTools, type UIMessage } from '@tanstack/ai-client';
import { deleteHighlightTool, searchLibraryTool, webSearchTool } from 'samwell-shared';
import { describe, expect, it } from 'vitest';

import { fakeCloud } from './fake-cloud.js';

const webSearch = webSearchTool.server(async ({ query }) => ({
  query,
  sources: [{ title: 'A', url: 'https://a.test', snippet: '' }],
}));
const serverTools = [searchLibraryTool, deleteHighlightTool, webSearch];

const search = { toolCalls: [{ id: 'web-1', name: 'web_search', input: { query: 'luxury' } }] };
const lookUp = { toolCalls: [{ id: 'lib-1', name: 'search_library', input: { query: 'luxury' } }] };
const forget = { text: 'May I? ', toolCalls: [{ id: 'del-1', name: 'delete_highlight', input: { id: 'hl-1' } }] };

function setUp(responses: Parameters<typeof fakeCloud>[0]) {
  const cloud = fakeCloud(responses, serverTools);
  const ran: string[] = [];
  const client = new ChatClient({
    threadId: 'thread',
    connection: cloud.connection(),
    initialMessages: [
      { id: 'journey', role: 'system', parts: [{ type: 'text', content: 'Their journey so far.' }] },
    ],
    tools: clientTools(
      searchLibraryTool.client(async () => {
        ran.push('search_library');
        return { books: [], total: 1, formatted: 'One book.' };
      }),
      deleteHighlightTool.client(async ({ id }) => {
        ran.push('delete_highlight');
        return { ok: true, id, type: 'highlight' as const };
      }),
    ),
  });
  return { client, cloud, ran };
}

async function until(check: () => boolean) {
  for (let i = 0; i < 200 && !check(); i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  expect(check()).toBe(true);
}

const said = (messages: UIMessage[]) =>
  messages
    .filter((m) => m.role === 'assistant')
    .flatMap((m) => m.parts)
    .flatMap((p) => (p.type === 'text' ? [p.content] : []))
    .join('');

const toolCall = (messages: UIMessage[], name: string) =>
  messages.flatMap((m) => m.parts).find((p) => p.type === 'tool-call' && p.name === name);

const hasSystemMessage = (request: { messages: { role: string }[] }) =>
  request.messages.some((m) => m.role === 'system');

describe('a cloud turn in ChatClient', () => {
  it('ends a web search and its answer as one turn, with no second request', async () => {
    const { client, cloud } = setUp([search, { text: 'Here is what I found.' }]);
    await client.sendMessage('who wrote it?');
    await until(() => client.getStatus() === 'ready');

    expect(cloud.requests).toHaveLength(1);
    expect(toolCall(client.getMessages(), 'web_search')).toMatchObject({ output: { query: 'luxury' } });
    expect(said(client.getMessages())).toBe('Here is what I found.');
    client.dispose();
  });

  it('runs a device tool called after a server tool, then continues once', async () => {
    const { client, cloud, ran } = setUp([search, lookUp, { text: 'It is in your Fashion collection.' }]);
    await client.sendMessage('do I have it?');
    await until(() => said(client.getMessages()) !== '' && !client.getIsLoading());

    expect(ran).toEqual(['search_library']);
    expect(cloud.requests).toHaveLength(2);
    // The continuation names the run it continues and carries the result.
    expect(cloud.requests[1]).toMatchObject({
      parentRunId: cloud.requests[0]?.runId,
      resume: [{ interruptId: 'client_tool_lib-1', status: 'resolved' }],
    });
    expect(said(client.getMessages())).toBe('It is in your Fashion collection.');
    // The server drops its message snapshot, so what it strips is not lost here.
    expect(hasSystemMessage(cloud.requests[1]!)).toBe(true);
    client.dispose();
  });

  it('runs an approved device tool, charging nothing for the round trip that only passes the approval on', async () => {
    const { client, cloud, ran } = setUp([forget, { text: 'Gone.' }]);
    await client.sendMessage('delete that highlight');
    await until(() => client.getInterrupts().length === 1);
    expect(ran).toEqual([]);

    const [approval] = client.getInterrupts();
    expect(approval).toMatchObject({ kind: 'tool-approval', toolName: 'delete_highlight', originalArgs: { id: 'hl-1' } });
    if (approval?.kind === 'tool-approval') approval.resolveInterrupt(true);
    await until(() => said(client.getMessages()).endsWith('Gone.'));

    expect(ran).toEqual(['delete_highlight']);
    expect(cloud.requests).toHaveLength(3);
    // The question, the approval (no model call), and the tool's result.
    await until(() => cloud.askedModel.length === 3);
    expect(cloud.askedModel).toEqual([true, false, true]);
    expect(hasSystemMessage(cloud.requests[2]!)).toBe(true);
    client.dispose();
  });

  it('tells the model a denied tool was declined, and runs nothing', async () => {
    const { client, cloud, ran } = setUp([forget, { text: 'Kept it.' }]);
    await client.sendMessage('delete that highlight');
    await until(() => client.getInterrupts().length === 1);

    const [approval] = client.getInterrupts();
    if (approval?.kind === 'tool-approval') approval.resolveInterrupt(false);
    await until(() => said(client.getMessages()).endsWith('Kept it.'));

    expect(ran).toEqual([]);
    expect(cloud.requests).toHaveLength(2);
    expect(toolCall(client.getMessages(), 'delete_highlight')).toMatchObject({
      approval: { approved: false },
    });
    client.dispose();
  });
});
