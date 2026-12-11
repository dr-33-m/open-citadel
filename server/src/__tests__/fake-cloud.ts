/**
 * The cloud's side of a chat turn with only the model faked: the real request
 * parsing, the real `chat()` loop, the real joining of steps, and the real
 * NDJSON wire. For tests that put the app's `ChatClient` against it.
 */
import { chat, chatParamsFromRequestBody, toHttpResponse, type StreamChunk, type Tool } from '@tanstack/ai';
import { fakeText, type FakeResponseStep } from '@tanstack/ai/testing';
import { fetchHttpStream } from '@tanstack/ai-client';
import type { SamwellBrain } from 'samwell-shared';

import { brainChunk } from '../chat/brain.js';
import { createOneRun } from '../one-run.js';
import { runIdentity, splitSystemMessages } from '../run-request.js';

/** What the app posted. */
export type SentRequest = {
  threadId: string;
  runId: string;
  parentRunId?: string;
  resume?: { interruptId: string; status: string; payload?: unknown }[];
  messages: { role: string; content?: unknown }[];
  tools: { name: string }[];
  forwardedProps: Record<string, unknown>;
};

export function fakeCloud(
  responses: FakeResponseStep[],
  serverTools: Tool[],
  /**
   * `tokensPerSecond` slows the model's writing, for a test that has to catch
   * it mid-reply. `brain` is named ahead of each finish, as the meter does.
   */
  { tokensPerSecond, brain }: { tokensPerSecond?: number; brain?: SamwellBrain } = {},
) {
  const model = fakeText({ tokensPerSecond });
  model.setResponses(responses);
  const requests: SentRequest[] = [];
  /** Per request, whether the model was asked anything: what the meter charges for. */
  const askedModel: boolean[] = [];

  async function respond(body: SentRequest, signal?: AbortSignal | null): Promise<Response> {
    const params = await chatParamsFromRequestBody(body);
    const { systemPrompts, conversation } = splitSystemMessages(params.messages);
    const oneRun = createOneRun();
    const index = requests.length - 1;
    const abortController = new AbortController();
    signal?.addEventListener('abort', () => abortController.abort(), { once: true });
    const stream = chat({
      abortController,
      adapter: model,
      messages: conversation as never,
      systemPrompts,
      tools: serverTools,
      ...runIdentity(params),
      promptCache: 'none',
      middleware: [oneRun.middleware],
    });
    async function* observed(): AsyncIterable<StreamChunk> {
      for await (const chunk of oneRun.join(stream)) {
        if (brain && chunk.type === 'RUN_FINISHED') yield brainChunk(brain, params.threadId, params.runId);
        yield chunk;
      }
      askedModel[index] = oneRun.calledModel();
    }
    return toHttpResponse(observed(), { abortController });
  }

  const connection = () =>
    fetchHttpStream('http://cloud.test/chat/http', {
      fetchClient: (async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as SentRequest;
        requests.push(body);
        return respond(body, init.signal);
      }) as typeof fetch,
    });

  return { connection, requests, askedModel, model };
}
