/**
 * A reply cut into the words and the cards between them.
 *
 * Samwell names a thing and puts its marker straight after, often before the
 * sentence has ended: "you have *Dune* [[book:bk-1]]. You are halfway." A card
 * is a block, so cutting there left the full stop to start the next line on its
 * own. Punctuation that follows a card goes back to the words before it.
 */
import type { PodcastCardKind } from '@/services/listening-tools/card';
import { replyMarkerPattern } from '@/utils/reply-markers';

export type ReplyPart =
  | { kind: 'text'; text: string }
  | { kind: 'ref' | 'suggest'; type: 'highlight' | 'thought'; id: string }
  | { kind: 'book'; id: string }
  | { kind: 'podcast'; type: PodcastCardKind; id: string };

/** Punctuation that opens the text after a card: it closes what came before. */
const STRAY_PUNCTUATION = /^[ \t]*([.,;:!?]+)(?=\s|$)/;
/** Words ending in these take no more punctuation: it is there, or it is a bullet. */
const ALREADY_CLOSED = /[.,;:!?\-+•]$/;

function cardFor(match: RegExpExecArray): ReplyPart {
  const [, verb, entry, thing, id] = match;
  if (thing === 'book') return { kind: 'book', id };
  if (thing === 'podcast' || thing === 'episode') {
    return { kind: 'podcast', type: thing === 'podcast' ? 'show' : 'episode', id };
  }
  return { kind: verb as 'ref' | 'suggest', type: entry as 'highlight' | 'thought', id };
}

/** Adds the words found after the cards so far, handing back any stray punctuation. */
function pushText(parts: ReplyPart[], text: string): void {
  const stray = parts.length > 0 ? STRAY_PUNCTUATION.exec(text) : null;
  if (!stray) {
    parts.push({ kind: 'text', text });
    return;
  }

  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const before = parts[i];
    if (before.kind !== 'text' || !before.text.trim()) continue;
    const words = before.text.trimEnd();
    if (!ALREADY_CLOSED.test(words)) parts[i] = { kind: 'text', text: words + stray[1] };
    break;
  }

  const rest = text.slice(stray[0].length).trimStart();
  if (rest) parts.push({ kind: 'text', text: rest });
}

/** The parts of a reply, or null when it has no markers and is plain markdown. */
export function replyParts(content: string): ReplyPart[] | null {
  if (!content.includes('[[')) return null;

  const parts: ReplyPart[] = [];
  const pattern = replyMarkerPattern();
  let end = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(content)) !== null) {
    if (match.index > end) pushText(parts, content.slice(end, match.index));
    parts.push(cardFor(match));
    end = pattern.lastIndex;
  }
  if (end < content.length) pushText(parts, content.slice(end));

  return parts;
}
