/**
 * What a reply's thought panel has to say: what he worked through before it,
 * and which brain answered. The button in the reply's footer opens it, and is
 * only there when there is one of the two to tell.
 */
import type { TurnActivity, TurnThought } from './turn-activity';

export interface ReplyThought {
  /** Null on a brain that did not think out loud. */
  thought: TurnThought | null;
  /** The name of the brain that answered. Null on a reply from the phone, and on old ones. */
  brain: string | null;
}

export function replyThought(activity: TurnActivity | null | undefined): ReplyThought | null {
  const thought = activity?.thought ?? null;
  const brain = activity?.brain?.label ?? null;
  return thought || brain ? { thought, brain } : null;
}

/**
 * "Thought for 8 seconds with Claude Sonnet 5.5", "Answered with Claude Haiku
 * 5.5" when there was no thinking to time, or just how long he thought.
 *
 * `thoughtFor` is the first half as the reasoning panel words it, or null.
 */
export function replyThoughtTitle(thoughtFor: string | null, brain: string | null): string {
  if (thoughtFor === null) return `Answered with ${brain}`;
  return brain ? `${thoughtFor} with ${brain}` : thoughtFor;
}
