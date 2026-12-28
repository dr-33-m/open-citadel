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

/**
 * Lower case, with every character still where it was. `toLowerCase` makes two
 * characters of the Turkish `İ`, so after one of those a position found in the
 * lowered copy was one off in the original, and tags were cut in the wrong place.
 */
function sameLengthLower(html: string): string {
  const lower = html.toLowerCase();
  return lower.length === html.length ? lower : html.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
}

const TAG_NAME = /^<(\/?)([a-z][a-z0-9]*)/;

export function stripMarkup(html: string, { skip, tagText, otherText, removedText = otherText }: StripOptions): string {
  const lower = sameLengthLower(html);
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

/** Whether the character after `<name` ends the name, so `<item` is not read as `<itemref`. */
const endsName = (next: string) => next === '>' || next === '/' || /\s/.test(next);

/**
 * Each `<name …>` opening tag, in order, cut at its real `>`, so a pattern run
 * on one afterwards reads one tag and never the rest of the file. Found with
 * `indexOf`: a file of `<item ` with no `>` costs one scan, where `<item\b[^>]*>`
 * scanned to its end from each of them.
 */
export function openingTags(html: string, name: string): string[] {
  const lower = sameLengthLower(html);
  const open = `<${name}`;
  const tags: string[] = [];
  let from = 0;
  for (;;) {
    const at = lower.indexOf(open, from);
    if (at === -1) return tags;
    from = at + open.length;
    if (!endsName(lower.charAt(from))) continue;
    const gt = html.indexOf('>', from);
    if (gt === -1) return tags;
    tags.push(html.slice(at, gt + 1));
    from = gt + 1;
  }
}

/**
 * The text between the first `<name>` (whose opening tag `accept` takes, when
 * given) and the `</name>` after it, as written: markup inside it is still
 * there. Undefined when there is none, or it never closes. One scan, so a page
 * of unclosed `<title` costs the same as one.
 */
export function firstElementText(
  html: string,
  name: string,
  accept: (openingTag: string) => boolean = () => true,
): string | undefined {
  const lower = sameLengthLower(html);
  const open = `<${name}`;
  let from = 0;
  for (;;) {
    const at = lower.indexOf(open, from);
    if (at === -1) return undefined;
    from = at + open.length;
    if (!endsName(lower.charAt(from))) continue;
    const gt = html.indexOf('>', from);
    if (gt === -1) return undefined;
    from = gt + 1;
    if (!accept(html.slice(at, gt + 1))) continue;
    const close = lower.indexOf(`</${name}`, gt + 1);
    return close === -1 ? undefined : html.slice(gt + 1, close);
  }
}

/**
 * The text inside every `<name …>…</name>`, in order (not nested), as written.
 * One scan: from each opening to its close, then on from there.
 */
export function elementTexts(html: string, name: string): string[] {
  const lower = sameLengthLower(html);
  const open = `<${name}`;
  const close = `</${name}`;
  const texts: string[] = [];
  let from = 0;
  for (;;) {
    const at = lower.indexOf(open, from);
    if (at === -1) return texts;
    from = at + open.length;
    if (!endsName(lower.charAt(from))) continue;
    const gt = html.indexOf('>', from);
    if (gt === -1) return texts;
    const end = lower.indexOf(close, gt + 1);
    if (end === -1) return texts;
    texts.push(html.slice(gt + 1, end));
    from = end + close.length;
  }
}

/** `<![CDATA[x]]>` as `x`, in one pass. */
export function unwrapCdata(text: string): string {
  const OPEN = '<![CDATA[';
  let out = '';
  let from = 0;
  for (;;) {
    const at = text.indexOf(OPEN, from);
    if (at === -1) return out + text.slice(from);
    const end = text.indexOf(']]>', at + OPEN.length);
    if (end === -1) return out + text.slice(from);
    out += text.slice(from, at) + text.slice(at + OPEN.length, end);
    from = end + 3;
  }
}
