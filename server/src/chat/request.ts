/**
 * Reading and checking a chat request: what the app is asking for, before
 * anything is decided about who pays or what answers.
 */
import type { Context } from 'hono';
import { MAX_IMAGE_BASE64_LENGTH, MAX_IMAGES_PER_REQUEST, readOnboardingFeeds } from 'samwell-shared';

import {
  MAX_CONVERSATION_TEXT_BYTES,
  readRunParams,
  requestBodyLimit,
  requireAllowedAttachments,
  splitSystemMessages,
  type RunParams,
} from '../run-request.js';

/**
 * The largest request this route reads: every image a request may carry, each
 * at its largest, and room for the words around them.
 */
export const MAX_CHAT_BODY_BYTES = MAX_IMAGES_PER_REQUEST * MAX_IMAGE_BASE64_LENGTH + MAX_CONVERSATION_TEXT_BYTES;

export const chatBodyLimit = requestBodyLimit(MAX_CHAT_BODY_BYTES);

/**
 * Which Samwell is answering: the one Samwell, or, for builds from before
 * the merge, the reading companion or Compass; or the introduction.
 *
 * Sent as a forwarded prop rather than inferred from the messages, because
 * the surfaces can carry identical text and only the caller knows which one it
 * is. Anything unrecognised is reading chat, so a stale client that predates
 * Compass-over-chat still gets a working assistant.
 *
 * `onboarding` reaching THIS route means the free grant is spent — the app
 * asked `/onboarding/status`, was told no, and sent the same conversation down
 * the metered path instead. Same Samwell, same tools, same script; the reader
 * is paying for it now. See `onboarding.ts`.
 *
 * `samwell` is reading and goals in one conversation, sent by builds that
 * dropped the Chat / Compass switch. `reading` and `compass` stay for the
 * builds that still have it: an install keeps its JavaScript until it
 * restarts onto an update, and a store build older than the update gate
 * cannot be asked to.
 */
export type SamwellMode = 'samwell' | 'reading' | 'compass' | 'onboarding';

export function readMode(props: RunParams['forwardedProps']): SamwellMode {
  const raw = props.mode;
  if (raw === 'samwell') return 'samwell';
  if (raw === 'compass') return 'compass';
  if (raw === 'onboarding') return 'onboarding';
  return 'reading';
}

/*
 * The one knob the app's cloud tune sheet dials, read from the same forwarded
 * props as the model id. A hint, not contract: a stale client that sends
 * nothing gets `medium`, and one that still sends the old four-way
 * `reasoningEffort` is understood too.
 */
const THINKING_BUDGETS = ['low', 'medium', 'high'] as const;
export type ThinkingBudget = (typeof THINKING_BUDGETS)[number];

export function readThinkingBudget(props: RunParams['forwardedProps']): ThinkingBudget {
  const raw =
    props.thinkingBudget ??
    // Older builds sent a four-way reasoning effort; `off` had no reasoning at
    // all, which the floor now does a little of.
    props.reasoningEffort;
  if ((THINKING_BUDGETS as readonly unknown[]).includes(raw)) return raw as ThinkingBudget;
  if (raw === 'off') return 'low';
  return 'medium';
}

/**
 * Whether the reader just spoke. A request that answers an interrupt (an
 * approval, a device tool's result) carries `resume` and is the same turn.
 */
export function isCountableUserTurn({ messages, resume }: Pick<RunParams, 'messages' | 'resume'>): boolean {
  if (resume?.length) return false;
  const last = messages.at(-1);
  if (!last || typeof last !== 'object') return true;
  return (last as { role?: unknown }).role === 'user';
}

export async function readChatRequest(c: Context) {
  const params = await readRunParams(c);
  const mode = readMode(params.forwardedProps);
  // The introduction has no way to attach anything, and the house often pays.
  requireAllowedAttachments(c, params.messages, { images: mode !== 'onboarding' });
  const { systemPrompts, conversation } = splitSystemMessages(params.messages);
  return {
    params,
    mode,
    // Onboarding's podcasts and blogs, for a build that can follow them. See
    // `ONBOARDING_FEEDS_PROP`.
    onboardingFeeds: readOnboardingFeeds(params.forwardedProps),
    thinkingBudget: readThinkingBudget(params.forwardedProps),
    isNewUserTurn: isCountableUserTurn(params),
    /** The session's grounding, which the app sends as system messages. */
    sessionSystemPrompts: systemPrompts,
    /** Everything else: what the model reads as the conversation. */
    conversation,
  };
}

export type ChatRequest = Awaited<ReturnType<typeof readChatRequest>>;
