/**
 * A reply with its pictures taken out.
 *
 * The markdown view fetches `![x](https://…)` the moment it draws it. A reply
 * is words a model wrote, and a model that has read a hostile page or feed can
 * be made to write an address with what it knows in the query, and the phone
 * would send it to whoever owns the server, unasked and unseen. Samwell never
 * has a picture to show in a reply (the cards are drawn by the app), so none is
 * drawn: the description stands in its place, as text.
 *
 * Code is left as written. Pure, so it can be tested on its own.
 */
const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g;
/** `![alt](address "title")`, and the reference form `![alt][label]`. */
const INLINE_IMAGE = /!\[([^\]\n]*)\]\((?:[^()\n]|\([^()\n]*\))*\)/g;
const REFERENCE_IMAGE = /!\[([^\]\n]*)\]\[[^\]\n]*\]/g;

export function withoutImages(markdown: string): string {
  if (!markdown.includes('![')) return markdown;
  return markdown
    .split(CODE)
    .map((part, index) => (index % 2 === 1 ? part : part.replace(INLINE_IMAGE, '$1').replace(REFERENCE_IMAGE, '$1')))
    .join('');
}
