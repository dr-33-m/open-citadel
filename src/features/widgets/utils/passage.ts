/**
 * The few lines of a book around where the reader stopped, for the medium
 * Continue reading widget: a little of what was read before the mark, and
 * more of what comes next.
 *
 * The book's text index (`services/book-text`) keeps each section as
 * paragraphs with the offset each starts at, and the reader's position as a
 * share of the section's characters. This joins the paragraphs either side
 * of that offset into one run of text, cut at word boundaries so the widget
 * never opens or ends on half a word.
 */

export type Passage = {
  /** What was already read, ending at the mark. Empty at a section's start. */
  before: string;
  /** What comes next, from the mark. */
  after: string;
};

export type PassageParagraph = { start: number; text: string };

/** How much of each side to keep, in characters. The widget clips what does not fit. */
const BEFORE_CHARS = 110;
const AFTER_CHARS = 340;

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The last `max` characters of `text`, starting on a whole word. */
function tail(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(text.length - max);
  const space = cut.indexOf(' ');
  return space === -1 ? cut : cut.slice(space + 1);
}

/** The first `max` characters of `text`, ending on a whole word. */
function head(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return space === -1 ? cut : cut.slice(0, space);
}

/**
 * The passage around `cursor`, a character offset into a section, from that
 * section's paragraphs (any order, any subset that covers the cursor).
 * Null when there is no text after the mark to show.
 */
export function passageAround(paragraphs: readonly PassageParagraph[], cursor: number): Passage | null {
  const ordered = [...paragraphs].sort((a, b) => a.start - b.start);
  const before: string[] = [];
  const after: string[] = [];

  for (const { start, text } of ordered) {
    const end = start + text.length;
    if (end <= cursor) before.push(text);
    else if (start >= cursor) after.push(text);
    else {
      // The mark falls inside this paragraph: move it back to the start of
      // the word it lands in.
      let split = Math.floor(cursor - start);
      while (split > 0 && !/\s/.test(text[split - 1])) split -= 1;
      before.push(text.slice(0, split));
      after.push(text.slice(split));
    }
  }

  const next = head(tidy(after.join(' ')), AFTER_CHARS);
  if (!next) return null;
  return { before: tail(tidy(before.join(' ')), BEFORE_CHARS), after: next };
}
