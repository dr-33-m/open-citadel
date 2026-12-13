/**
 * The marker protocol Samwell writes into a reply, and the reply without it.
 *
 *   [[ref:highlight:hl-123]] / [[ref:thought:th-123]]  an existing entry, read-only
 *   [[suggest:highlight:sugg-1]] / [[suggest:thought:sugg-1]]  a proposal, approve/reject
 *   [[book:bk-123]]  a book from the library, shown with its cover
 *   [[podcast:pod-1]] / [[episode:ep-1]]  a show or an episode, shown with its artwork
 *
 * One pattern for drawing a reply (`replyParts` puts a card where each marker
 * is), copying one and previewing one, so they never disagree about what a
 * marker looks like.
 */

/** A fresh global pattern: `exec` keeps its place in `lastIndex`, so one is never shared. */
export function replyMarkerPattern(): RegExp {
  return /\[\[(?:(ref|suggest):(highlight|thought)|(book|podcast|episode)):([^\]]+)\]\]/g;
}

/**
 * A reply as text to paste somewhere else: the markers dropped (they mean
 * nothing outside the app, and the reply already names what each one shows),
 * the gaps they leave closed up. Markdown is kept, as ChatGPT's copy keeps it.
 */
export function plainReply(content: string): string {
  return content
    .replace(replyMarkerPattern(), '')
    // Inside a line only: leading spaces are a nested list's indent.
    .replace(/(\S)[ \t]{2,}/g, '$1 ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * A reply as one line of plain words, for a list that shows how a chat ended:
 * no markers, and none of the markdown that the line cannot draw.
 */
export function replyPreview(content: string): string {
  // A marker before a full stop takes its space with it.
  const closedUp = content.replace(new RegExp(`[ \\t]*${replyMarkerPattern().source}(?=[.,;:!?])`, 'g'), '');
  return (
    plainReply(closedUp)
      // What starts a line: headings, quotes, bullets and list numbers.
      .replace(/^[ \t]*(?:#{1,6}[ \t]+|>[ \t]?|[-*+][ \t]+|\d+\.[ \t]+)/gm, '')
      // A link is its words.
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/(\*\*|__|`)(.+?)\1/g, '$2')
      // Single * or _ only round whole words, so `snake_case` and 2 * 3 stay.
      .replace(/(^|[^\w*])([*_])(\S(?:.*?\S)?)\2(?![\w*])/gm, '$1$3')
      .replace(/\s+/g, ' ')
      .trim()
  );
}
