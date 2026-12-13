/**
 * The text of some HTML, taken out in one pass.
 *
 * What goes in is whatever a stranger put in a page, a feed or a book, and it
 * is read on the one thread that answers a server's users, or draws a phone's
 * screen. The patterns this replaces (`<[^>]+>`, `<!--[\s\S]*?-->`,
 * `<script[\s\S]*?</script>`) begin again from each `<` and run to the end of
 * the input to find that the closing half is not there, so a page made of
 * nothing but openings cost the square of its length: minutes, for two
 * megabytes. Here each position is looked at once, and once the input has no
 * more `>` (or no more `-->`, or no more `</script`) that is remembered, so the
 * next opening is not searched for either.
 *
 * Pure, so it can be tested on its own.
 */
export interface StripOptions {
  /** Elements whose whole contents are left out. */
  skip: ReadonlySet<string>;
  /**
   * What a particular tag becomes (`name` is lower case, `closing` is `</name>`),
   * or undefined for `otherText`. A tag that ends a line is where this says so.
   */
  tagText?: (name: string, closing: boolean) => string | undefined;
  /** What every other tag becomes. */
  otherText: string;
  /** What a comment or a skipped element becomes. Defaults to `otherText`. */
  removedText?: string;
}

const TAG_NAME = /^<(\/?)([a-z][a-z0-9]*)/;

export function stripMarkup(html: string, { skip, tagText, otherText, removedText = otherText }: StripOptions): string {
  const lower = html.toLowerCase();
  const unclosed = new Set<string>();
  let noMoreTagEnds = false;
  let noMoreCommentEnds = false;
  let out = '';
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, lt);
    if (html.startsWith('<!--', lt) && !noMoreCommentEnds) {
      const end = html.indexOf('-->', lt + 4);
      if (end === -1) {
        noMoreCommentEnds = true;
      } else {
        out += removedText;
        i = end + 3;
        continue;
      }
    }
    const gt = noMoreTagEnds ? -1 : html.indexOf('>', lt + 1);
    if (gt === -1) {
      // Not a tag: no `>` follows, so it is only a `<` in the text.
      noMoreTagEnds = true;
      out += '<';
      i = lt + 1;
      continue;
    }
    const named = TAG_NAME.exec(lower.slice(lt, lt + 24));
    const closing = named?.[1] === '/';
    const name = named?.[2] ?? '';
    if (!closing && skip.has(name) && !unclosed.has(name)) {
      const close = lower.indexOf(`</${name}`, gt + 1);
      if (close !== -1) {
        const closeEnd = html.indexOf('>', close);
        out += removedText;
        i = closeEnd === -1 ? html.length : closeEnd + 1;
        continue;
      }
      unclosed.add(name);
    }
    out += tagText?.(name, closing) ?? otherText;
    i = gt + 1;
  }
  return out;
}

/**
 * The text between the first `<name>` and the `</name>` after it, as written
 * (markup inside it is still there), or undefined. Found with `indexOf`, so a
 * page of unclosed `<title` costs one scan, not one for each.
 */
export function firstElementText(html: string, name: string): string | undefined {
  const lower = html.toLowerCase();
  const open = `<${name}`;
  let from = 0;
  for (;;) {
    const at = lower.indexOf(open, from);
    if (at === -1) return undefined;
    const next = lower.charAt(at + open.length);
    if (next === '>' || next === '/' || /\s/.test(next)) {
      const gt = html.indexOf('>', at);
      if (gt === -1) return undefined;
      const close = lower.indexOf(`</${name}`, gt + 1);
      return close === -1 ? undefined : html.slice(gt + 1, close);
    }
    from = at + open.length;
  }
}
