import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

/*
 * A structured analysis through the real OpenRouter adapter: titles, tags,
 * takeaways, the journal and compaction summaries.
 *
 * `@openrouter/sdk` used to be patched because it checked a non-streamed
 * answer against a schema that required `system_fingerprint` and the
 * prompt/completion split inside `cost_details`, both of which OpenRouter
 * often leaves out, so every one of these jobs failed with a 502. The adapter
 * now streams a structured answer, and streamed chunks are not checked, so the
 * patch is gone. The adapter's non-streamed method still has the same strict
 * schema: these tests hold the request to `stream: true` and leave both fields
 * out, so an upgrade that goes back to it fails here rather than in
 * production.
 */

const updates: { id: string; update: Record<string, unknown> }[] = [];
vi.mock('../db.js', () => ({
  updateUsageEvent: async (id: string, update: Record<string, unknown>) => {
    updates.push({ id, update });
  },
}));

const { runStructuredAnalysis } = await import('../structured-analysis.js');

/** The answer as OpenRouter streams it, without the two fields in question. */
function streamed(model: string) {
  const chunk = { id: 'gen-1766000000-abcdef', object: 'chat.completion.chunk', created: 1_766_000_000, model };
  const events = [
    {
      ...chunk,
      choices: [{ index: 0, delta: { role: 'assistant', content: '{"title":"Finishing ' }, finish_reason: null }],
    },
    { ...chunk, choices: [{ index: 0, delta: { content: 'one book"}' }, finish_reason: null }] },
    { ...chunk, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
    {
      ...chunk,
      choices: [],
      usage: {
        prompt_tokens: 120,
        completion_tokens: 40,
        total_tokens: 160,
        cost: 0.0000312,
        prompt_tokens_details: { cached_tokens: 0 },
        cost_details: { upstream_inference_cost: null },
      },
    },
  ];
  const lines = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
  return new Response(`${lines}data: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  updates.length = 0;
});

describe('a structured analysis', () => {
  // A catalogue model, which can stream structured output natively, and one
  // the library does not list, which takes its other path.
  it.each(['z-ai/glm-5.3-flash', 'google/gemini-3-flash'])('parses %s and records what it cost', async (modelId) => {
    process.env.OPENROUTER_API_KEY = 'test-key';
    const sent: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', async (input: Request) => {
      sent.push((await input.clone().json()) as Record<string, unknown>);
      return streamed(modelId);
    });

    const result = await runStructuredAnalysis({
      modelId,
      systemPrompts: ['Title this.'],
      messages: [{ role: 'user', content: 'How do I finish a book?' }],
      schema: z.object({ title: z.string() }),
      usageEventId: 'job-1',
    });

    expect(result).toEqual({ title: 'Finishing one book' });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ stream: true, provider: { zdr: true }, response_format: { type: 'json_schema' } });
    // The library's prompt caching is off: no session id, no cache markers.
    expect(sent[0]).not.toHaveProperty('session_id');
    expect(JSON.stringify(sent[0])).not.toContain('cache_control');
    expect(updates).toEqual([
      {
        id: 'job-1',
        update: expect.objectContaining({
          status: 'completed',
          promptTokens: 120,
          completionTokens: 40,
          costUsd: 0.0000312,
        }),
      },
    ]);
  });
});
