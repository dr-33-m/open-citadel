/**
 * A chat request as the app sends it, read the same way by both chat routes.
 */
import { chatParamsFromRequestBody } from '@tanstack/ai';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

/**
 * AG-UI's `RunAgentInput`, validated: the thread, this run, the messages, the
 * tools the app can run, its forwarded props, and, on a continuation, the run
 * it continues (`parentRunId`) and the answers to what stopped it (`resume`).
 */
export type RunParams = Awaited<ReturnType<typeof chatParamsFromRequestBody>>;

export async function readRunParams(c: Context): Promise<RunParams> {
  try {
    return await chatParamsFromRequestBody(await c.req.json());
  } catch (error) {
    // The library's message names the field at fault.
    const message = error instanceof Error ? error.message : 'Not a chat request.';
    throw new HTTPException(400, { message });
  }
}

/**
 * The app's system messages apart from the conversation.
 *
 * They are the session's grounding (the book, the journey, the setup notes)
 * and go into the system prompts, after the persona.
 */
export function splitSystemMessages(messages: RunParams['messages']) {
  const systemPrompts: string[] = [];
  const conversation: RunParams['messages'] = [];
  for (const message of messages) {
    const { role, content } = message as { role?: string; content?: unknown };
    if (role !== 'system') conversation.push(message);
    else if (typeof content === 'string' && content.trim()) systemPrompts.push(content);
  }
  return { systemPrompts, conversation };
}

/** The `chat()` options that tie a run to its thread and to the run it continues. */
export function runIdentity(params: RunParams) {
  return {
    threadId: params.threadId,
    runId: params.runId,
    ...(params.parentRunId ? { parentRunId: params.parentRunId } : {}),
    ...(params.resume ? { resume: params.resume } : {}),
  };
}
