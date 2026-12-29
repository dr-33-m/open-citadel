import { rmSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * A turn through `/chat/http` with only OpenRouter faked: the real request
 * parsing, the real database and billing, the real adapter. What is asserted
 * is what leaves for OpenRouter, what reaches the app, and what the ledger
 * says afterwards.
 */
const dir = await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const made = mkdtempSync(join(tmpdir(), 'samwell-chat-router-'));
  process.env.DATABASE_URL = `file:${join(made, 'test.db')}`;
  process.env.OPENROUTER_API_KEY = 'test-key';
  delete process.env.REVENUECAT_SECRET_API_KEY;
  delete process.env.UTILITY_MODEL_ID;
  delete process.env.ONBOARDING_MODEL_ID;
  return made;
});
vi.mock('../identity.js', () => ({ readIdentity: async () => ({ id: 'account:reader', kind: 'account' }) }));

const { CLOUD_MODEL_CATALOG } = await import('samwell-shared');
const { db, initDb } = await import('../db.js');
const { chatRoutes } = await import('../chat/route.js');
const { turnRunning } = await import('../chat/running.js');
const { sessionIdFor } = await import('../chat/model-request.js');

const ACCOUNT = 'account:reader';
const THREAD = 'thread-0b7e9c1a-raw-id';
const SECRET_WORDS = 'my diary says something private';
const HAIKU = 'anthropic/claude-haiku-5.5-20261007';
const SONNET = 'anthropic/claude-sonnet-5.5-20260928';

type Sent = { headers: Headers; body: Record<string, any> };
let sent: Sent[] = [];
let upstream: (body: Record<string, any>, signal: AbortSignal) => Response;

function answer(model: string, usage: Record<string, unknown> = { cost: 0.01 }): Response {
  const base = { id: 'gen-1', object: 'chat.completion.chunk', created: 1, model };
  const events = [
    { ...base, choices: [{ index: 0, delta: { role: 'assistant', content: 'Hello.' }, finish_reason: null }] },
    {
      ...base,
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1_000, completion_tokens: 100, total_tokens: 1_100, ...usage },
      openrouter_metadata: {
        requested: 'openrouter/auto',
        strategy: 'auto',
        attempt: 1,
        pipeline: [
          {
            type: 'plugin',
            name: 'jev-router',
            data: { resolved_models: [model], reason: 'light task', candidates: [{ model, effort: 'low' }] },
          },
        ],
      },
    },
  ];
  const text = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new Response(text, { headers: { 'content-type': 'text/event-stream' } });
}

function refusal(): Response {
  return Response.json({ error: { code: 404, message: 'No endpoints found matching your max price' } }, { status: 404 });
}

/** What OpenRouter's record says a generation cost, by its id. */
const records = new Map<string, number>();

vi.stubGlobal('fetch', async (input: Request | string) => {
  if (typeof input === 'string') {
    const cost = records.get(new URL(input).searchParams.get('id') ?? '');
    return cost === undefined ? new Response('{}', { status: 404 }) : Response.json({ data: { total_cost: cost } });
  }
  const body = JSON.parse(await input.clone().text());
  sent.push({ headers: input.headers, body });
  return upstream(body, input.signal);
});

let runs = 0;

async function turn({ mode = 'samwell', messages, depth }: { mode?: string; messages?: unknown[]; depth?: string } = {}) {
  const response = await chatRoutes.request('/http', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      threadId: THREAD,
      runId: `run-${++runs}`,
      state: {},
      context: [],
      tools: [],
      forwardedProps: { mode, modelId: 'anthropic/claude-opus-5.5', ...(depth ? { depth } : {}) },
      messages: messages ?? [{ id: `m-${runs}`, role: 'user', content: SECRET_WORDS }],
    }),
  });
  const text = await response.text();
  const chunks = response.ok ? text.trim().split('\n').map((line) => JSON.parse(line)) : [];
  return { status: response.status, json: response.ok ? null : JSON.parse(text), chunks, runId: `run-${runs}` };
}

async function setBalance(neurons: number) {
  await db.execute({
    sql: `INSERT INTO account_credits (account_id, plan, source, balance, reserved, period_end_ms, updated_at_ms)
          VALUES (?, 'maester', 'subscription', ?, 0, ?, 1)
          ON CONFLICT(account_id) DO UPDATE SET balance = excluded.balance, reserved = 0`,
    args: [ACCOUNT, neurons, Date.now() + 86_400_000],
  });
}

const balance = async () =>
  Number((await db.execute({ sql: 'SELECT balance FROM account_credits WHERE account_id = ?', args: [ACCOUNT] })).rows[0].balance);

const event = async (runId: string) =>
  (await db.execute({ sql: 'SELECT * FROM usage_events WHERE id = ?', args: [runId] })).rows[0];

const custom = (chunks: any[], name: string) => chunks.find((c) => c.type === 'CUSTOM' && c.name === name)?.value;

const logs: string[] = [];

beforeAll(async () => {
  await initDb();
  for (const level of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logs.push(args.map(String).join(' ')));
  }
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  sent = [];
  logs.length = 0;
  upstream = () => answer(HAIKU);
  await setBalance(2_500);
});

describe('what a routed turn sends', () => {
  it('asks the Auto Router, with no list of models, whatever the app named', async () => {
    await turn();
    expect(sent).toHaveLength(1);
    expect(sent[0].body.model).toBe('openrouter/auto');
    expect(sent[0].body).not.toHaveProperty('models');
    expect(sent[0].body).not.toHaveProperty('reasoning');
  });

  it('asks the router to spend little, unless they asked him to think deeply', async () => {
    await turn();
    expect(sent[0].body.plugins).toEqual([{ id: 'auto-router', cost_tier: 'low' }]);
    await turn({ depth: 'deep' });
    expect(sent[1].body.plugins).toEqual([{ id: 'auto-router', cost_tier: 'high' }]);
    await turn({ depth: 'something else' });
    expect(sent[2].body.plugins).toEqual([{ id: 'auto-router', cost_tier: 'low' }]);
  });

  it('asks for zero data retention, and caps the price by the balance', async () => {
    await turn();
    expect(sent[0].body.provider).toEqual({ zdr: true, max_price: { prompt: 78.0214, completion: 500 } });
  });

  it('names the conversation by a hash, never by its id', async () => {
    await turn();
    expect(sent[0].body.session_id).toBe(sessionIdFor(ACCOUNT, THREAD));
    expect(sent[0].body.session_id).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(sent[0].body)).not.toContain(THREAD);
  });

  it('turns on prompt caching, keeps one tool at a time, and asks for router metadata', async () => {
    await turn();
    expect(sent[0].body.cache_control).toEqual({ type: 'ephemeral' });
    expect(sent[0].body.parallel_tool_calls).toBe(false);
    expect(sent[0].headers.get('x-openrouter-metadata')).toBe('enabled');
  });

  it('runs the introduction on one fixed model, still with zero data retention', async () => {
    await turn({ mode: 'onboarding' });
    expect(sent[0].body.model).toBe('z-ai/glm-5.3-flash');
    expect(sent[0].body.provider).toEqual({ zdr: true });
    expect(sent[0].body).not.toHaveProperty('cache_control');
  });
});

describe('the ceiling', () => {
  // A router that honours `max_price` by picking a cheaper model.
  const priceAware = (body: Record<string, any>) => answer(body.provider.max_price.prompt < 2 ? HAIKU : SONNET);

  it('changes nothing on a full balance', async () => {
    upstream = priceAware;
    const { chunks } = await turn();
    expect(custom(chunks, 'samwell-brain').modelId).toBe(SONNET);
  });

  it('gets a lighter brain near empty, in one request', async () => {
    upstream = priceAware;
    await setBalance(20);
    const { chunks } = await turn();
    expect(sent).toHaveLength(1);
    expect(custom(chunks, 'samwell-brain').modelId).toBe(HAIKU);
  });

  it('answers on the server’s own model when the router refuses the price', async () => {
    upstream = (body) => (body.model === 'openrouter/auto' ? refusal() : answer('z-ai/glm-5.3-flash-20260826'));
    await setBalance(1);
    const { chunks, runId } = await turn();

    expect(sent.map((request) => request.body.model)).toEqual(['openrouter/auto', 'z-ai/glm-5.3-flash']);
    const retry = sent[1].body;
    expect(retry.provider).toEqual({ zdr: true });
    expect(retry.session_id).toBe(sent[0].body.session_id);
    expect(retry.tools).toEqual(sent[0].body.tools);
    expect(retry.tools.length).toBeGreaterThan(0);
    expect(retry.parallel_tool_calls).toBe(false);
    expect(retry).not.toHaveProperty('cache_control');

    // The reader sees an answer and no error.
    expect(chunks.some((c) => c.type === 'RUN_ERROR')).toBe(false);
    expect(chunks.some((c) => c.type === 'TEXT_MESSAGE_CONTENT')).toBe(true);
    expect(chunks.filter((c) => c.type === 'RUN_STARTED')).toHaveLength(1);
    expect(custom(chunks, 'samwell-brain').label).toBe('GLM 5.3 Flash');
    expect((await event(runId)).model_id).toBe('z-ai/glm-5.3-flash-20260826');
    expect(logs.filter((line) => line.includes('price_retry'))).toHaveLength(1);
  });
});

describe('a turn with an image', () => {
  const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3_000, 7)]).toString('base64');
  const withPhoto = () => [
    {
      id: 'photo',
      role: 'user',
      content: [
        { type: 'text', text: 'What is this?' },
        { type: 'image', source: { type: 'data', value: photo, mimeType: 'image/jpeg' } },
      ],
    },
  ];
  /** Each row of the server's catalogue that reads images and calls tools. */
  const seeing = CLOUD_MODEL_CATALOG.filter((m) => m.capabilities.includes('vision')).map((m) => m.id);
  const blind = CLOUD_MODEL_CATALOG.filter((m) => !m.capabilities.includes('vision')).map((m) => m.id);

  it('reaches OpenRouter as the picture, inline, after the words', async () => {
    await turn({ messages: withPhoto() });
    expect(sent[0].body.messages.at(-1)).toEqual({
      role: 'user',
      content: [
        { type: 'text', text: 'What is this?' },
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${photo}`, detail: 'auto' } },
      ],
    });
  });

  it('lets the router pick only a model that can see', async () => {
    await turn({ messages: withPhoto() });
    expect(sent[0].body.model).toBe('openrouter/auto');
    expect(sent[0].body.plugins).toHaveLength(1);
    expect(sent[0].body.plugins[0]).toMatchObject({ id: 'auto-router', cost_tier: 'low' });

    const allowed: string[] = sent[0].body.plugins[0].allowed_models;
    expect(allowed.sort()).toEqual([...seeing].sort());
    expect(blind.length).toBeGreaterThan(0);
    for (const id of blind) expect(allowed).not.toContain(id);
    // Zero retention and the price ceiling still hold.
    expect(sent[0].body.provider).toMatchObject({ zdr: true, max_price: expect.anything() });
  });

  it('holds while an earlier turn still sends its photo', async () => {
    await turn({
      messages: [...withPhoto(), { id: 'a', role: 'assistant', content: 'A page.' }, { id: 'u', role: 'user', content: 'And?' }],
    });
    expect(sent[0].body.plugins[0].allowed_models).toContain('anthropic/claude-sonnet-5.5');
  });

  it('is retried on a model that can see, with the picture, when the router refuses', async () => {
    upstream = (body) => (body.model === 'openrouter/auto' ? refusal() : answer('z-ai/glm-5.3-flash-20260826'));
    const { chunks } = await turn({ messages: withPhoto() });

    const retry = sent[1].body;
    expect(retry.model).toBe('z-ai/glm-5.3-flash');
    expect(seeing).toContain(retry.model);
    expect(retry).not.toHaveProperty('plugins');
    expect(retry.messages.at(-1).content[1].image_url.url).toContain(photo);
    expect(chunks.some((c) => c.type === 'RUN_ERROR')).toBe(false);
  });

  it('writes none of the picture to the log', async () => {
    await turn({ messages: withPhoto() });
    expect(logs.join('\n')).not.toContain(photo.slice(0, 40));
  });
});

describe('what a turn costs', () => {
  it('charges what OpenRouter says it cost, and records who answered', async () => {
    const { chunks, runId } = await turn();

    // $0.01 at $0.0008 a neuron is 12.5, rounded up.
    expect(await balance()).toBe(2_487);
    expect(custom(chunks, 'samwell-credits')).toEqual({ balance: 2_487, available: 2_487 });
    const row = await event(runId);
    expect(row.model_id).toBe(HAIKU);
    expect(row.cost_usd).toBe(0.01);
    expect(row.credits_charged).toBe(13);
    // What was held while it ran, a small share of the 2,500.
    expect(row.credits_reserved).toBeGreaterThan(13);
    expect(row.credits_reserved).toBeLessThan(100);
  });

  it('names the brain just ahead of the finish', async () => {
    const { chunks } = await turn();
    expect(custom(chunks, 'samwell-brain')).toEqual({ modelId: HAIKU, label: 'Claude Haiku 5.5' });
    const at = (match: (c: any) => boolean) => chunks.findIndex(match);
    expect(at((c) => c.name === 'samwell-brain')).toBeLessThan(at((c) => c.type === 'RUN_FINISHED'));
  });

  it('prices the tokens at the served model’s rate when no cost is reported', async () => {
    upstream = () => answer(SONNET, { prompt_tokens: 10_000, completion_tokens: 1_000, prompt_tokens_details: { cached_tokens: 0 } });
    const { runId } = await turn();
    // $2 and $10 a million: $0.03, which is 37.5 neurons.
    expect((await event(runId)).credits_charged).toBe(38);
  });

  it('stops at zero when the last turn costs more than is left', async () => {
    upstream = () => answer(HAIKU, { cost: 1 });
    await setBalance(3);
    const { chunks, runId } = await turn();

    expect(await balance()).toBe(0);
    expect(custom(chunks, 'samwell-credits')).toEqual({ balance: 0, available: 0 });
    expect((await event(runId)).credits_charged).toBe(3);
    const ledger = await db.execute({ sql: 'SELECT credits, balance_after FROM credit_ledger WHERE request_id = ?', args: [runId] });
    expect(ledger.rows[0]).toMatchObject({ credits: -3, balance_after: 0 });
  });

  it('answers a reader with nothing left with the out of neurons 402, and sends nothing', async () => {
    await setBalance(0);
    const { status, json } = await turn();
    expect(status).toBe(402);
    expect(json).toEqual({ error: 'insufficient_credits', required: 1, available: 0 });
    expect(sent).toHaveLength(0);
  });
});

describe('holding and stopping', () => {
  const reserved = async () =>
    Number((await db.execute({ sql: 'SELECT reserved FROM account_credits WHERE account_id = ?', args: [ACCOUNT] })).rows[0].reserved);

  /** A reply that writes `first` and then says nothing more until it is cut off. */
  function unfinished(first: string, signal: AbortSignal): Response {
    const event = { id: 'gen-cut', object: 'chat.completion.chunk', created: 1, model: HAIKU, choices: [{ index: 0, delta: { role: 'assistant', content: first }, finish_reason: null }] };
    const body = new ReadableStream<Uint8Array>({
      start: (out) => {
        out.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
        // As a real connection does when it is closed from this side.
        signal.addEventListener('abort', () => out.error(signal.reason), { once: true });
      },
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
  }

  /** Starts a turn and leaves it running. */
  async function open(): Promise<{ response: Response; runId: string }> {
    const runId = `run-${++runs}`;
    const response = await chatRoutes.request('/http', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        threadId: `${THREAD}-${runs}`, runId, state: {}, context: [], tools: [], forwardedProps: { mode: 'samwell' },
        messages: [{ id: `m-${runs}`, role: 'user', content: SECRET_WORDS }],
      }),
    });
    return { response, runId };
  }

  /** Reads until his first words arrive, then closes the connection as the stop button does. */
  async function stopAfterFirstWords(response: Response) {
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';
    while (!text.includes('TEXT_MESSAGE_CONTENT')) text += decoder.decode((await reader.read()).value);
    await reader.cancel();
  }

  it('holds what the turn may cost while it runs, and lets go of it at the end', async () => {
    const { response } = await open();
    const during = await reserved();
    await response.text();
    expect(during).toBeGreaterThan(1);
    expect(during).toBeLessThan(500);
    expect(await reserved()).toBe(0);
  });

  it('does not let turns started together spend the same neurons', async () => {
    upstream = (_body, signal) => unfinished('Hel', signal);
    records.set('gen-cut', 0);
    await setBalance(4);
    const turns = await Promise.all([open(), open(), open()]);
    // Three of the four held by one, the last by another, and nothing for the third.
    expect(turns.map((t) => t.response.status).sort()).toEqual([200, 200, 402]);
    expect(await reserved()).toBe(4);
    await Promise.all(turns.filter((t) => t.response.ok).map((t) => stopAfterFirstWords(t.response)));
    await vi.waitFor(async () => expect(await reserved()).toBe(0), { timeout: 4_000 });
    records.clear();
  });

  it('charges a stopped reply what OpenRouter says it came to', async () => {
    records.set('gen-cut', 0.004);
    upstream = (_body, signal) => unfinished('Hel', signal);
    const { response, runId } = await open();
    await stopAfterFirstWords(response);
    // $0.004 at a maester's $0.0008 a neuron.
    await vi.waitFor(async () => expect((await event(runId)).credits_charged).toBe(5), { timeout: 5_000 });
    expect(await balance()).toBe(2_495);
    expect(await reserved()).toBe(0);
    records.clear();
  });

  it('charges a reply stopped before its first word only what OpenRouter has a record of', async () => {
    const silent = (signal: AbortSignal) =>
      new Response(new ReadableStream({ start: (out) => signal.addEventListener('abort', () => out.error(signal.reason), { once: true }) }), {
        headers: { 'content-type': 'text/event-stream', 'x-generation-id': 'gen-silent' },
      });
    let asked = false;
    upstream = (_body, signal) => {
      asked = true;
      return silent(signal);
    };
    records.set('gen-silent', 0.004);
    const { response, runId } = await open();
    const reader = response.body!.getReader();
    await vi.waitFor(() => expect(asked).toBe(true));
    // The headers are read a moment after they are sent.
    await new Promise((resolve) => setTimeout(resolve, 50));
    await reader.cancel();
    await vi.waitFor(async () => expect((await event(runId)).credits_charged).toBe(5), { timeout: 5_000 });
    expect(await reserved()).toBe(0);
    records.clear();
  });

  it('is known to be running until it has been charged', async () => {
    records.set('gen-cut', 0.004);
    upstream = (_body, signal) => unfinished('Hel', signal);
    const { response, runId } = await open();
    expect(turnRunning(runId)).toBe(true);
    await stopAfterFirstWords(response);
    await vi.waitFor(() => expect(turnRunning(runId)).toBe(false), { timeout: 5_000 });
    expect((await event(runId)).credits_charged).toBe(5);
    records.clear();
  });

  it('lets go of what it held when the reader left before the reply began', async () => {
    const runId = `run-${++runs}`;
    const response = await chatRoutes.request('/http', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.abort(),
      body: JSON.stringify({
        threadId: `${THREAD}-${runs}`, runId, state: {}, context: [], tools: [], forwardedProps: { mode: 'samwell' },
        messages: [{ id: `m-${runs}`, role: 'user', content: SECRET_WORDS }],
      }),
    });
    expect(response.status).toBe(408);
    expect((await event(runId)).status).toBe('errored');
    expect(await reserved()).toBe(0);
    expect(await balance()).toBe(2_500);
  });

  it('charges nothing for a turn that failed', async () => {
    upstream = () => Response.json({ error: { code: 400, message: 'Bad request' } }, { status: 400 });
    const { runId } = await turn();
    expect((await event(runId)).status).toBe('errored');
    expect(await balance()).toBe(2_500);
    expect(await reserved()).toBe(0);
  });
});

describe('the routing log', () => {
  it('says who answered and why, and nothing of what was said', async () => {
    await turn();
    const line = logs.find((entry) => entry.startsWith('[Router]'));
    expect(line).toContain(`served=${HAIKU}`);
    expect(line).toContain('reason="light task"');
    expect(line).toContain(`candidates=${HAIKU}:low`);
    expect(line).toContain('cost=0.01');
    expect(logs.join('\n')).not.toContain(SECRET_WORDS);
  });
});
