/**
 * How much conversation a turn may carry, and what happens to the rest.
 */
import {
  clearToolResults,
  composeStrategies,
  evictOldest,
  summarizeOldest,
  withCompaction,
} from '../compaction.js';
import { threadCheckpoints } from '../compaction-checkpoints.js';
import { summarizeForCompaction } from '../compaction-summary.js';

/**
 * Share of a model's context window that conversation messages may occupy.
 *
 * The rest pays for what is not in `messages` and is charged anyway: the
 * Samwell persona and the session's book grounding (`systemPrompts`), the tool
 * schemas, and the room the reply itself needs. Two thirds leaves comfortable
 * headroom on every model in the catalogue while still only compacting a
 * conversation that has genuinely run long.
 */
export const CONTEXT_BUDGET_RATIO = 0.66;

/**
 * The most conversation any single request may carry, whatever the window.
 *
 * The ratio above was written when the catalogue topped out at 200k tokens,
 * where two thirds is 132k and reads as generous. Every model in the catalogue
 * is now a million or more, where the same ratio is 660,000 - and because a
 * conversation is re-sent in full on every turn, that is licence for one
 * thread to grow until a single message costs more than a month of ordinary
 * use. Measured on real traffic, the worst 11% of turns were 91% of all spend,
 * and the worst single turn accumulated 14.6 million prompt tokens.
 *
 * A window being large is not a reason to fill it. The ratio still governs
 * small-window models, where it is the binding constraint; this governs
 * everything else, and it is what stops a long conversation from becoming an
 * expensive one.
 */
const ABSOLUTE_COMPACTION_CEILING = 60_000;

export function chatCompaction({
  contextTokens,
  modelId,
  accountId,
  threadId,
}: {
  contextTokens: number;
  modelId: string;
  accountId: string;
  threadId: string;
}) {
  // A share of the window rather than all of it: the system prompts, the tool
  // schemas and the reply reserve are all charged against the same budget and
  // none of them are in `messages`, so compacting only once the messages alone
  // fill the window would still overflow.
  const budget = Math.min(Math.floor(contextTokens * CONTEXT_BUDGET_RATIO), ABSOLUTE_COMPACTION_CEILING);

  return withCompaction({
    maxTokens: budget,
    strategy: composeStrategies(
      // Cheap and lossless in meaning: keeps every turn, drops only what old
      // tool calls returned.
      clearToolResults(),
      // Costs one model call, keeps what was actually said. A reading
      // companion whose whole value is continuity should not forget the book
      // you told it about two hundred messages ago.
      summarizeOldest({
        summarize: (dropped, previous) => summarizeForCompaction({ dropped, previous, modelId, accountId }),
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
          `~${info.before}->${info.after} tokens (budget ${budget})`,
      );
    },
  });
}
