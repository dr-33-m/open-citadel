/**
 * How much conversation a turn may carry, and what happens to the rest.
 */
import type { ModelMessage } from '@tanstack/ai';

import {
  clearToolResults,
  composeStrategies,
  estimateMessageTokens,
  estimateTextTokens,
  evictOldest,
  summarizeOldest,
  withCompaction,
} from '../compaction.js';
import { threadCheckpoints } from '../compaction-checkpoints.js';
import { summarizeForCompaction } from '../compaction-summary.js';

/**
 * Share of a model's context window that conversation messages may occupy,
 * where the model is known (the introduction, which runs on a fixed one).
 *
 * The rest pays for what is not in `messages` and is charged anyway: the
 * Samwell persona and the session's book grounding (`systemPrompts`), the tool
 * schemas, and the room the reply itself needs.
 */
export const CONTEXT_BUDGET_RATIO = 0.66;

/**
 * The most conversation a chat request may carry, whichever model answers.
 *
 * The router picks the model after the request is built, so there is no window
 * to take a share of. A fixed figure does not need one: 60,000 tokens, plus
 * the prompts, the tools and a long reply, is comfortably inside 128,000, the
 * smallest window any model worth routing to has, and OpenRouter leaves out of
 * the pool any model the request would not fit.
 *
 * It is small on purpose. A conversation is re-sent in full on every turn, and
 * a switch of model pays to write all of it into a new cache, so this bounds
 * both what a long thread costs and what a switch costs. Measured on real
 * traffic, the worst 11% of turns were 91% of all spend.
 */
export const COMPACTION_BUDGET_TOKENS = 60_000;

/** What a request is about to send, roughly: for the price ceiling. */
export function estimatePromptTokens(conversation: unknown[], systemPrompts: string[]): number {
  const messages = conversation.reduce<number>((sum, message) => sum + estimateMessageTokens(message as ModelMessage), 0);
  const prompts = systemPrompts.reduce((sum, text) => sum + estimateTextTokens(text), 0);
  // Compaction runs after this and trims the messages to its budget.
  return Math.min(messages, COMPACTION_BUDGET_TOKENS) + prompts;
}

export function chatCompaction({ accountId, threadId }: { accountId: string; threadId: string }) {
  return withCompaction({
    maxTokens: COMPACTION_BUDGET_TOKENS,
    strategy: composeStrategies(
      // Cheap and lossless in meaning: keeps every turn, drops only what old
      // tool calls returned.
      clearToolResults(),
      // Costs one model call, keeps what was actually said. A reading
      // companion whose whole value is continuity should not forget the book
      // you told it about two hundred messages ago.
      summarizeOldest({
        summarize: (dropped, previous) => summarizeForCompaction({ dropped, previous, accountId }),
        // Reused by this conversation's next requests, and by the round trips
        // of this turn's tool calls.
        checkpoints: threadCheckpoints(accountId, threadId),
      }),
      // Last resort, if summarising failed or was not enough.
      evictOldest(),
    ),
    onCompact: (info) => {
      console.log(
        `[Compaction] ${info.messagesBefore}->${info.messagesAfter} messages, ` +
          `~${info.before}->${info.after} tokens (budget ${COMPACTION_BUDGET_TOKENS})`,
      );
    },
  });
}
