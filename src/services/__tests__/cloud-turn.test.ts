import {
  deleteHighlightTool,
  finishOnboardingTool,
  followBlogsTool,
  searchLibraryTool,
  webSearchTool,
} from 'samwell-shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { replyThought } from '@/utils/reply-thought';
import { NO_ACTIVITY, parseActivity, serializeActivity, withBrain, withThought, type TurnActivity } from '@/utils/turn-activity';

import { fakeCloud } from '../../../server/src/__tests__/fake-cloud';
import { stubBuffer } from '../../../server/src/__tests__/stub-connector';
import type { ConnectorStore } from '../../../server/src/connectors/store';
import { connectorToolsFor } from '../../../server/src/connectors/tools';

/*
 * Whole cloud turns: `sendCloudChatTurn` and its real ChatClient, over the
 * wire to the server's real chat pipeline, with only the model faked and the
 * device's tools stubbed.
 */

let cloud: ReturnType<typeof fakeCloud>;
/** Requests (by number, from 0) whose connection fails partway through. */
let drops = new Set<number>();
/** Device tools that ran, in order. */
let ran: string[] = [];

vi.mock('@tanstack/ai-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/ai-client')>();
  return {
    ...actual,
    xhrHttpStream: () => ({
      async *connect(...args: Parameters<ReturnType<typeof cloud.connection>['connect']>) {
        const request = cloud.requests.length;
        let seen = 0;
        for await (const chunk of cloud.connection().connect(...args)) {
          // What the phone's transport says when the connection fails under it.
          if (drops.has(request) && seen === 2) throw new Error('Stream response body read failed');
          seen += 1;
          yield chunk;
        }
      },
    }),
  };
});
vi.mock('@/services/chat-tools', () => ({
  toolStatus: () => 'Working on it…',
  formatToolResultForLLM: () => 'formatted',
  runExplainApp: () => ({ formatted: '' }),
  executeToolCall: async (name: string) => {
    ran.push(name);
    return { result: name === 'search_library' ? { books: [], total: 0 } : { success: true } };
  },
}));
vi.mock('@/services/onboarding-tools', () => ({
  runFollowBlogs: async () => {
    ran.push('follow_blogs');
    return { ok: true, followed: [], failed: [] };
  },
  runFinishOnboarding: async () => {
    ran.push('finish_onboarding');
    return { ok: true };
  },
}));
vi.mock('@/services/onboarding-tools/format', () => ({ onboardingActionNote: () => null }));
vi.mock('@/services/samwell-memory', () => ({ buildMemoryBlock: () => 'What he remembers.' }));
vi.mock('@/services/journey', () => ({ buildJourneySnapshot: () => 'Reading one book.' }));
vi.mock('@/services/compass-tools', () => ({}));
vi.mock('@/services/listening-tools', () => ({}));
vi.mock('@/components/toast/toast-provider', () => ({ showToast: vi.fn() }));
vi.mock('@/stores/upgrade-offer', () => ({ moreNeuronsOffer: () => null }));
vi.mock('@/lib/observe', () => ({ reportHandled: vi.fn(), track: vi.fn(), startTimer: () => () => 0 }));
vi.mock('@/components/icons', () => ({ ArrowRight: () => null }));
vi.mock('@/lib/network', () => ({
  reportCloudReached: () => {},
  reportCloudUnreached: () => {},
  waitForConnection: async () => true,
}));
vi.mock('@/utils/backoff', () => ({ retryDelayMs: () => 0 }));
vi.mock('@/services/cloud-identity', () => ({ cloudHeaders: async () => ({}) }));
vi.mock('@/services/chat-image-files', () => ({ chatImageBase64: async () => '/9j/4AAQ' }));

const { showToast } = await import('@/components/toast/toast-provider');
const { useApprovalStore } = await import('@/stores/approval');
const { sendCloudChatTurn } = await import('@/services/cloud-chat');

const serverTools = [
  searchLibraryTool,
  deleteHighlightTool,
  followBlogsTool,
  finishOnboardingTool,
  webSearchTool.server(async ({ query }) => ({ query, sources: [] })),
];

const call = (name: string, input: unknown, id = `${name}-1`) => ({ toolCalls: [{ id, name, input }] });
const lookUp = call('search_library', { query: 'luxury' });
const forget = { text: 'May I? ', ...call('delete_highlight', { id: 'hl-1' }) };

function script(responses: Parameters<typeof fakeCloud>[0], options?: Parameters<typeof fakeCloud>[2]) {
  cloud = fakeCloud(responses, serverTools, options);
}

type Turn = Partial<Parameters<typeof sendCloudChatTurn>[0]>;

function turn(overrides: Turn = {}) {
  return sendCloudChatTurn({
    baseUrl: 'https://cloud.test',
    sessionId: 's1',
    bookId: null,
    history: [],
    content: 'Hello',
    onStreamingContent: () => {},
    onThinkingContent: () => {},
    onToolStatus: () => {},
    ...overrides,
  });
}

/** The approval card, once it is up. */
async function card() {
  await vi.waitFor(() => expect(useApprovalStore.getState().pendingBySession.has('s1')).toBe(true));
  return useApprovalStore.getState().pendingBySession.get('s1')!.request;
}

const answer = (approved: boolean) => useApprovalStore.getState().respond('s1', approved);

const systemMessages = (request: number) =>
  cloud.requests[request]!.messages.filter((message) => message.role === 'system').length;

beforeEach(() => {
  drops = new Set();
  ran = [];
  useApprovalStore.getState().clearSession('s1');
  vi.mocked(showToast).mockClear();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async () => ({ ok: true, status: 200 }));
});

describe('a turn with a device tool', () => {
  it('runs it, sends the result, and returns what he says next', async () => {
    script([lookUp, { text: 'It is not in your library.' }]);
    await expect(turn()).resolves.toBe('It is not in your library.');

    expect(ran).toEqual(['search_library']);
    expect(cloud.requests).toHaveLength(2);
    expect(cloud.requests[1]!.resume).toEqual([
      expect.objectContaining({ interruptId: 'client_tool_search_library-1', status: 'resolved' }),
    ]);
    // The journey travels with every request of the turn.
    expect(systemMessages(1)).toBe(systemMessages(0));
    expect(systemMessages(0)).toBeGreaterThan(0);
  });

  it('pauses a model that keeps asking for the same thing, and stops sending', async () => {
    script(Array.from({ length: 20 }, (_, i) => call('search_library', { query: 'same' }, `again-${i}`)));
    const onPaused = vi.fn();
    await turn({ onPaused });

    expect(onPaused).toHaveBeenCalledWith('circling');
    await new Promise((resolve) => setTimeout(resolve, 200));
    // The third ask is the one that is circling, and its result is never sent.
    expect(cloud.requests).toHaveLength(3);
  });
});

describe('a turn with a photo', () => {
  const photo = { id: 'p1', uri: 'file:///p1.jpg', mimeType: 'image/jpeg' as const, width: 10, height: 10 };
  const sentPhoto = { type: 'image', source: { type: 'data', value: '/9j/4AAQ', mimeType: 'image/jpeg' } };
  const userContent = (request: number) =>
    cloud.requests[request]!.messages.filter((message) => message.role === 'user').at(-1)!.content;

  it('sends it with the words, and again with a tool’s result', async () => {
    script([lookUp, { text: 'That is a library card.' }]);
    await expect(turn({ content: 'What is this?', images: [photo] })).resolves.toBe('That is a library card.');

    const content = [{ type: 'text', text: 'What is this?' }, sentPhoto];
    expect(userContent(0)).toEqual(content);
    expect(userContent(1)).toEqual(content);
  });

  it('sends a photo with no words', async () => {
    script([{ text: 'A garden.' }]);
    await expect(turn({ content: '', images: [photo] })).resolves.toBe('A garden.');
    expect(userContent(0)).toEqual([sentPhoto]);
  });
});

describe('a turn that needs the reader’s go-ahead', () => {
  it('runs the tool once they allow it', async () => {
    script([forget, { text: 'Deleted.' }]);
    const done = turn();

    expect(await card()).toMatchObject({ toolName: 'delete_highlight', input: { id: 'hl-1' } });
    expect(ran).toEqual([]);
    answer(true);

    await expect(done).resolves.toContain('Deleted.');
    expect(ran).toEqual(['delete_highlight']);
    // The question, the approval (which asks the model nothing), the result.
    expect(cloud.askedModel).toEqual([true, false, true]);
  });

  it('runs nothing when they say no, and he carries on', async () => {
    script([forget, { text: 'Kept it.' }]);
    const done = turn();
    await card();
    answer(false);

    await expect(done).resolves.toContain('Kept it.');
    expect(ran).toEqual([]);
    expect(cloud.requests).toHaveLength(2);
    expect(cloud.requests[1]!.resume).toEqual([
      expect.objectContaining({ status: 'resolved', payload: { approved: false } }),
    ]);
  });

  it('ends at once when stopped while the card is up', async () => {
    script([forget, { text: 'Should never be asked for.' }]);
    const stop = new AbortController();
    const done = turn({ signal: stop.signal });
    await card();
    stop.abort();

    await expect(done).resolves.toBe('May I?');
    expect(ran).toEqual([]);
    expect(useApprovalStore.getState().pendingBySession.size).toBe(0);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(cloud.requests).toHaveLength(1);
    expect(showToast).not.toHaveBeenCalled();
  });
});

/*
 * A connector's write runs on the server, so the question reaches the app as a
 * `server-tool-approval`: a tool it has no definition of. The server's side is
 * the real connector tools against a pretend Buffer.
 */
describe('a write to a connected service', () => {
  let buffer: ReturnType<typeof stubBuffer>;
  const post = {
    channelId: 'ch-1',
    channelName: 'opencitadel',
    text: 'Reading is the whole point.',
    mode: 'addToQueue',
    schedulingType: 'automatic',
  };
  const find = call('__lazy__tool__discovery__', { toolNames: ['buffer_create_post'] });
  const write = (input: unknown) => ({ text: 'May I? ', ...call('buffer_create_post', input) });

  function connected(responses: Parameters<typeof fakeCloud>[0]) {
    const { access_token } = buffer.issue();
    const store = {
      connection: async () => ({ tokens: { accessToken: access_token, clientId: 'c' }, needsReconnect: false }),
      markNeedsReconnect: async () => {},
    } as unknown as ConnectorStore;
    cloud = fakeCloud(responses, connectorToolsFor(store, 'account:a', ['buffer']).tools);
  }

  beforeEach(() => {
    buffer = stubBuffer();
    vi.stubGlobal('fetch', (input: RequestInfo, init?: RequestInit) =>
      String(input).endsWith('/health') ? Promise.resolve({ ok: true, status: 200 }) : buffer.fetch(input, init),
    );
  });

  it('shows what will be sent, and sends it once they allow it', async () => {
    connected([find, write(post), { text: 'It is in your queue.' }]);
    const statuses: (string | null)[] = [];
    const done = turn({ onToolStatus: (status) => statuses.push(status) });

    expect(await card()).toMatchObject({ toolName: 'buffer_create_post', input: post });
    expect(buffer.log.calls).toEqual([]);
    answer(true);

    await expect(done).resolves.toContain('It is in your queue.');
    // The channel is checked first, and its name stays with us.
    const { channelName: _, ...sent } = post;
    expect(buffer.log.calls).toEqual([
      { name: 'get_channel', args: { channelId: 'ch-1' } },
      { name: 'create_post', args: sent },
    ]);
    expect(statuses).toContain('Waiting for your OK…');
    expect(statuses).toContain('Sending it to Buffer…');
  });

  it('sends nothing when they say no, and he carries on', async () => {
    connected([find, write(post), { text: 'Left it alone.' }]);
    const done = turn();
    await card();
    answer(false);

    await expect(done).resolves.toContain('Left it alone.');
    expect(buffer.log.mcpRequests).toBe(0);
  });

  it('keeps the write among the steps once it is sent, and says when they said no', async () => {
    connected([find, write(post), { text: 'It is in your queue.' }]);
    let sent: TurnActivity = NO_ACTIVITY;
    const done = turn({ onActivity: (activity) => (sent = activity) });
    await card();
    answer(true);
    await done;
    expect(sent.steps.map((step) => [step.tool, step.status, step.title])).toEqual([
      ['buffer_create_post', 'done', 'Sent a post to Buffer'],
    ]);

    connected([find, write(post), { text: 'Left it alone.' }]);
    let refused: TurnActivity = NO_ACTIVITY;
    const declined = turn({ onActivity: (activity) => (refused = activity) });
    await card();
    answer(false);
    await declined;
    expect(refused.steps.map((step) => [step.tool, step.status, step.title, step.detail])).toEqual([
      ['buffer_create_post', 'declined', 'A post for Buffer', 'You said no'],
    ]);
  });

  it('keeps the write among the steps when he looked something up first', async () => {
    const both = call('__lazy__tool__discovery__', { toolNames: ['buffer_get_account', 'buffer_create_post'] });
    for (const answerIs of [true, false]) {
      connected([both, call('buffer_get_account', {}), write(post), { text: 'Done.' }]);
      let last: TurnActivity = NO_ACTIVITY;
      const done = turn({ onActivity: (activity) => (last = activity) });
      await card();
      answer(answerIs);
      await done;
      expect(last.steps.map((step) => [step.tool, step.status])).toEqual([
        ['buffer_get_account', 'done'],
        ['buffer_create_post', answerIs ? 'done' : 'declined'],
      ]);
    }
  });

  it('is asked about every time, even in the same chat', async () => {
    connected([
      find,
      write(post),
      { ...call('buffer_create_post', { ...post, text: 'And another.' }, 'second') },
      { text: 'Both queued.' },
    ]);
    const done = turn();
    await card();
    answer(true);
    await vi.waitFor(() =>
      expect(useApprovalStore.getState().pendingBySession.get('s1')?.request.input).toMatchObject({
        text: 'And another.',
      }),
    );
    answer(false);

    await expect(done).resolves.toContain('Both queued.');
    expect(buffer.log.calls.filter((c) => c.name === 'create_post')).toHaveLength(1);
  });

  it('posts nothing when the name they approved is not that channel', async () => {
    connected([find, write({ ...post, channelName: 'somebody else' }), { text: 'That was the wrong channel.' }]);
    const done = turn();
    await card();
    answer(true);

    await expect(done).resolves.toContain('wrong channel');
    expect(buffer.log.calls.map((c) => c.name)).toEqual(['get_channel']);
  });
});

describe('onboarding', () => {
  const goodbye = call('finish_onboarding', { goodbye: 'Enjoy your library.' });

  it('ends on finish_onboarding with the goodbye, and asks nothing more', async () => {
    script([goodbye]);
    await expect(turn({ mode: 'onboarding' })).resolves.toBe('Enjoy your library.');
    expect(ran).toEqual(['finish_onboarding']);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(cloud.requests).toHaveLength(1);
  });

  it('gets there through a card', async () => {
    script([call('follow_blogs', { blog_ids: ['x'] }), goodbye]);
    const parts: string[] = [];
    const done = turn({ mode: 'onboarding', onReplyPart: (part) => parts.push(part) });
    await card();
    answer(true);

    await expect(done).resolves.toBe('Enjoy your library.');
    expect(ran).toEqual(['follow_blogs', 'finish_onboarding']);
    expect(cloud.requests).toHaveLength(3);
  });
});

describe('a web search', () => {
  it('shows the answer while it is still being written', async () => {
    const reply = 'Here is what the search turned up, said at some length so it takes a while.';
    script([call('web_search', { query: 'luxury' }), { text: reply }], { tokensPerSecond: 60 });
    let shownEarly = false;

    await expect(
      turn({
        onStreamingContent: (content) => {
          // `askedModel` is filled in once the server's stream has ended.
          if (content && cloud.askedModel.length === 0) shownEarly = true;
        },
      }),
    ).resolves.toBe(reply);

    expect(shownEarly).toBe(true);
    expect(cloud.requests).toHaveLength(1);
  });
});

describe('a connection that drops', () => {
  it('sends the reader’s message again', async () => {
    script([{ text: 'Half of the first try.' }, { text: 'All of the second.' }]);
    drops = new Set([0]);

    await expect(turn()).resolves.toBe('All of the second.');
    expect(cloud.requests).toHaveLength(2);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('sends a tool’s result again, as the same continuation, without running the tool twice', async () => {
    script([lookUp, { text: 'Lost on the way.' }, { text: 'Here it is.' }]);
    drops = new Set([1]);

    await expect(turn()).resolves.toBe('Here it is.');
    expect(ran).toEqual(['search_library']);
    expect(cloud.requests).toHaveLength(3);
    const [, dropped, again] = cloud.requests;
    expect(again!.resume).toEqual(dropped!.resume);
    expect(again!.parentRunId).toBe(dropped!.parentRunId);
    expect(again!.runId).not.toBe(dropped!.runId);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('sends a reply to a card again without asking them twice', async () => {
    script([forget, { text: 'Lost on the way.' }, { text: 'Kept it.' }]);
    drops = new Set([1]);
    const done = turn();
    await card();
    answer(false);

    await expect(done).resolves.toContain('Kept it.');
    expect(useApprovalStore.getState().pendingBySession.size).toBe(0);
    expect(cloud.requests).toHaveLength(3);
    expect(cloud.requests[2]!.resume).toEqual(cloud.requests[1]!.resume);
  });
});

describe('which brain answered', () => {
  const brain = { modelId: 'anthropic/claude-haiku-5.5-20261007', label: 'Claude Haiku 5.5' };

  it('comes off the stream, is kept with the reply, and is still there when the chat is reopened', async () => {
    script([{ text: 'Hi.' }], { brain });
    const heard = vi.fn();
    await turn({ onBrain: heard });
    expect(heard).toHaveBeenLastCalledWith(brain);

    // What the chat store keeps in `chat_messages.activity`, and reads back.
    const kept = serializeActivity(withBrain(withThought(null, '', null), heard.mock.lastCall![0]));
    expect(replyThought(parseActivity(kept))).toEqual({ thought: null, brain: 'Claude Haiku 5.5' });
  });

  it('is kept beside what he thought', () => {
    const kept = serializeActivity(withBrain(withThought(null, 'Let me see.', 8), brain));
    expect(replyThought(parseActivity(kept))).toEqual({
      thought: { text: 'Let me see.', seconds: 8 },
      brain: 'Claude Haiku 5.5',
    });
  });
});

describe('how hard he was asked to think', () => {
  it('goes to the server with every message, Everyday unless they chose Deep', async () => {
    script([{ text: 'Hello.' }]);
    await turn();
    expect(cloud.requests[0]!.forwardedProps).toMatchObject({ depth: 'everyday' });

    script([{ text: 'Hello.' }]);
    await turn({ depth: 'deep' });
    expect(cloud.requests[0]!.forwardedProps).toMatchObject({ depth: 'deep' });
  });
});
