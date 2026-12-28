/**
 * A chat request as the app sends it, read the same way by both chat routes.
 */
import { chatParamsFromRequestBody, convertMessagesToModelMessages } from '@tanstack/ai';
import type { Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { checkAttachments, imagesIn, type AttachmentRefusal } from 'samwell-shared';

/**
 * Room for a conversation's words, its tool results and the JSON around them.
 * Words come nowhere near it.
 */
export const MAX_CONVERSATION_TEXT_BYTES = 4 * 1024 * 1024;

/**
 * Refuses a request over `maxSize` before it is read. The whole conversation
 * arrives on every request and is parsed in memory, so something has to bound
 * it before the parsing does.
 */
export function requestBodyLimit(maxSize: number) {
  return bodyLimit({
    maxSize,
    onError: (c) => c.json({ error: 'request_too_large', limit: maxSize }, 413),
  });
}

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
 * Refuses a request whose attachments break the shared limits, naming which,
 * and says whether it carries any image. `images: false` is for a conversation
 * that takes none at all.
 *
 * Read from the messages as the model would be sent them, so an image cannot
 * come in by a side door: `chat()` restores a tool result's parts from its
 * metadata.
 */
export function requireAllowedAttachments(
  c: Context,
  messages: RunParams['messages'],
  { images = true } = {},
): { carriesImages: boolean } {
  const sent = convertMessagesToModelMessages(messages as never);
  const carriesImages = sent.some((message) => imagesIn(message.content).length > 0);
  const refusal: AttachmentRefusal | null =
    !images && carriesImages ? 'unsupported_attachment' : checkAttachments(sent);
  if (refusal) {
    throw new HTTPException(400, { res: c.json({ error: 'attachment_refused', reason: refusal }, 400) });
  }
  return { carriesImages };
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

/** Far more than the setup notes, which are a few facts about the device. */
const MAX_HOUSE_NOTES_CHARS = 16_000;

/**
 * The setup notes of a turn the house pays for, cut at a size. Compaction keeps
 * the conversation within its budget and never touches the system prompts, so
 * these were the one part of a free turn a client could make as long as it liked.
 */
export function houseSystemPrompts(prompts: readonly string[]): string[] {
  let room = MAX_HOUSE_NOTES_CHARS;
  return prompts.flatMap((prompt) => {
    const kept = prompt.slice(0, room);
    room -= kept.length;
    return kept ? [kept] : [];
  });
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
