/**
 * A reply in which no picture can be drawn.
 *
 * The markdown view fetches `![x](https://…)` the moment it draws it. A reply
 * is words a model wrote, and a model that has read a hostile page or feed can
 * be made to write an address with what it knows in the query, and the phone
 * would send it to whoever owns the server, unasked and unseen. Samwell never
 * has a picture to show in a reply (the cards are drawn by the app).
 *
 * Matching the forms of a picture was not enough: the parser accepts more of
 * them than a pattern sees (brackets inside the description, a line break in
 * it, a reference defined elsewhere). So nothing is matched. Every `![` has its
 * `!` escaped, which leaves an ordinary link the reader can tap, or plain
 * brackets, and never a picture.
 *
 * What looks like code is not trusted either: this finds code more simply than
 * the parser does, and a picture between two escaped backticks was let through
 * as code and then drawn. An escape would show in real code, so there the two
 * characters are parted by a space instead. Pure, so it can be tested on its own.
 */
const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g;

/** Escapes a `!` that nothing has escaped yet: after an even run of backslashes, each pair of which is one backslash. */
function escapeBang(_: string, slashes: string): string {
  return slashes.length % 2 === 0 ? `${slashes}\\![` : `${slashes}![`;
}

export function withoutImages(markdown: string): string {
  if (!markdown.includes('![')) return markdown;
  return markdown
    .split(CODE)
    .map((part, index) => (index % 2 === 1 ? part.replaceAll('![', '! [') : part.replace(/(\\*)!\[/g, escapeBang)))
    .join('');
}
