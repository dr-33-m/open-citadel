import type { StreamChunk, TokenUsage } from '@tanstack/ai';
import { describe, expect, it } from 'vitest';

import { createOneRun } from '../one-run.js';

const chunk = (type: string, extra: Record<string, unknown> = {}) => ({ type, ...extra }) as unknown as StreamChunk;

/** One scripted run: chunks to pass through, and usage reports where a step's would arrive. */
type Step = StreamChunk | { usage: TokenUsage };

async function collect(script: Step[]) {
  const run = createOneRun();
  async function* source() {
    for (const step of script) {
      if ('type' in step) yield step;
      else await run.middleware.onUsage?.({} as never, step.usage);
    }
  }
  const out: StreamChunk[] = [];
  for await (const c of run.join(source())) out.push(c);
  return out;
}

const types = (chunks: StreamChunk[]) => chunks.map((c) => c.type);

const first: TokenUsage = {
  promptTokens: 100,
  completionTokens: 5,
  totalTokens: 105,
  cost: 0.01,
  promptTokensDetails: { cachedTokens: 80 },
};
const second: TokenUsage = {
  promptTokens: 300,
  completionTokens: 50,
  totalTokens: 350,
  cost: 0.02,
  promptTokensDetails: { cachedTokens: 90 },
};

describe('createOneRun', () => {
  it('joins a server tool step and the answer into one finish with summed usage', async () => {
    const out = await collect([
      chunk('RUN_STARTED'),
      chunk('TOOL_CALL_START', { toolCallName: 'web_search' }),
      { usage: first },
      chunk('RUN_FINISHED', { usage: first }),
      chunk('TOOL_CALL_RESULT'),
      chunk('TEXT_MESSAGE_CONTENT', { delta: 'answer' }),
      { usage: second },
      chunk('RUN_FINISHED', { usage: second }),
    ]);
    expect(types(out)).toEqual([
      'RUN_STARTED',
      'TOOL_CALL_START',
      'TOOL_CALL_RESULT',
      'TEXT_MESSAGE_CONTENT',
      'RUN_FINISHED',
    ]);
    expect((out.at(-1) as { usage?: unknown }).usage).toEqual({
      promptTokens: 400,
      completionTokens: 55,
      totalTokens: 455,
      cost: expect.closeTo(0.03, 10),
      promptTokensDetails: { cachedTokens: 170 },
    });
  });

  it('gives no cost at all when one step reported none, so the bill is not short', async () => {
    for (const steps of [
      [first, { ...second, cost: undefined }],
      [{ ...first, cost: undefined }, second],
    ]) {
      const out = await collect([chunk('RUN_STARTED'), { usage: steps[0] }, { usage: steps[1] }, chunk('RUN_FINISHED')]);
      const usage = (out.at(-1) as { usage?: Record<string, unknown> }).usage;
      expect(usage).not.toHaveProperty('cost');
      expect(usage?.promptTokens).toBe(400);
    }
  });

  it('streams the answer after a step while the model is still writing it', async () => {
    const run = createOneRun();
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    async function* source() {
      yield chunk('RUN_STARTED');
      yield chunk('RUN_FINISHED');
      yield chunk('TEXT_MESSAGE_CONTENT', { delta: 'first words' });
      await held; // the model has not finished
      yield chunk('RUN_FINISHED');
    }
    const joined = run.join(source())[Symbol.asyncIterator]();
    expect((await joined.next()).value.type).toBe('RUN_STARTED');
    expect((await joined.next()).value.type).toBe('TEXT_MESSAGE_CONTENT');
    release();
    expect((await joined.next()).value.type).toBe('RUN_FINISHED');
    expect((await joined.next()).done).toBe(true);
  });

  it('keeps the finish when the loop stopped on a tool call, since no other is coming', async () => {
    const out = await collect([chunk('RUN_STARTED'), chunk('RUN_FINISHED'), chunk('TOOL_CALL_RESULT')]);
    expect(types(out)).toEqual(['RUN_STARTED', 'TOOL_CALL_RESULT', 'RUN_FINISHED']);
  });

  it('drops an earlier finish when a later step fails, so nothing is settled', async () => {
    const out = await collect([
      chunk('RUN_STARTED'),
      { usage: first },
      chunk('RUN_FINISHED'),
      chunk('TOOL_CALL_RESULT'),
      chunk('RUN_ERROR', { message: 'upstream' }),
    ]);
    expect(types(out)).toEqual(['RUN_STARTED', 'TOOL_CALL_RESULT', 'RUN_ERROR']);
  });

  it('ends the run under the id it started with, though each model call has its own', async () => {
    const finished = await collect([
      chunk('RUN_STARTED', { runId: 'step-1' }),
      chunk('RUN_FINISHED', { runId: 'step-1' }),
      chunk('RUN_FINISHED', { runId: 'step-2' }),
    ]);
    expect(finished.map((c) => (c as { runId?: string }).runId)).toEqual(['step-1', 'step-1']);
    const failed = await collect([chunk('RUN_STARTED', { runId: 'step-1' }), chunk('RUN_ERROR', { runId: 'step-2' })]);
    expect((failed[1] as { runId?: string }).runId).toBe('step-1');
  });

  it('never sends the app a snapshot of the messages the server holds', async () => {
    const out = await collect([chunk('RUN_STARTED'), chunk('MESSAGES_SNAPSHOT'), chunk('RUN_FINISHED')]);
    expect(types(out)).toEqual(['RUN_STARTED', 'RUN_FINISHED']);
  });

  it('passes a finish with no usage through as it was', async () => {
    const out = await collect([chunk('RUN_STARTED'), chunk('RUN_FINISHED')]);
    expect((out[1] as { usage?: unknown }).usage).toBeUndefined();
  });

  it('says the model was asked only once a model call is about to be made', async () => {
    const run = createOneRun();
    await run.middleware.onConfig?.({ phase: 'init' } as never, {} as never);
    expect(run.calledModel()).toBe(false);
    await run.middleware.onConfig?.({ phase: 'beforeModel' } as never, {} as never);
    expect(run.calledModel()).toBe(true);
  });
});
