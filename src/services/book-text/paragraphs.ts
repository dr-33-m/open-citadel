import { firstElementText, stripMarkup } from 'samwell-shared';

import { decodeEntities } from '@/utils/html-entities';

/** Elements that end one paragraph and begin the next. */
const BLOCK = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'ul', 'ol', 'blockquote', 'section', 'article', 'aside', 'header', 'footer', 'figure', 'figcaption', 'table', 'tr', 'pre', 'dd', 'dt', 'dl', 'hr']);
/** Past this, a "paragraph" is a book with no block markup, cut into readable pieces. */
const LONGEST_PARAGRAPH = 1_600;

/** Whitespace in one paragraph, collapsed. */
const squeeze = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Text with every tag and entity gone, on one line. */
export function plainText(html: string): string {
  return squeeze(decodeEntities(stripMarkup(html, { skip: NOTHING, otherText: ' ' })));
}

const NOTHING: ReadonlySet<string> = new Set();
/** Longer than any heading: a "title" that runs on is not one, and is not read whole. */
const MAX_HEADING_SOURCE = 2_000;

/**
 * A run of text with no paragraphs in it, cut at sentence ends into pieces no
 * longer than the cap. Walks one index along the text: cutting the rest off
 * and keeping it at every piece copied a whole unmarked book over and over.
 */
function splitLong(text: string): string[] {
  if (text.length <= LONGEST_PARAGRAPH) return [text];
  const pieces: string[] = [];
  let at = 0;
  while (text.length - at > LONGEST_PARAGRAPH) {
    const limit = at + LONGEST_PARAGRAPH;
    const sentenceEnd = Math.max(text.lastIndexOf('. ', limit - 2), text.lastIndexOf('? ', limit - 2), text.lastIndexOf('! ', limit - 2));
    const space = text.lastIndexOf(' ', limit - 1);
    const cut = sentenceEnd - at > LONGEST_PARAGRAPH / 2 ? sentenceEnd + 1 : space > at ? space : limit;
    const piece = text.slice(at, cut).trim();
    if (piece) pieces.push(piece);
    at = cut;
    while (text.charCodeAt(at) === 32) at++;
  }
  const rest = text.slice(at).trim();
  if (rest) pieces.push(rest);
  return pieces;
}

/**
 * A chapter's XHTML as its paragraphs, in order: what Samwell numbers, cites
 * and reads from. Each block element (a paragraph, a heading, a list item, a
 * quotation) is one paragraph; a line break inside one is a space. Scripts,
 * styles and the document head say nothing a reader sees, so they are gone.
 */
export function htmlToParagraphs(html: string): string[] {
  // One pass (`stripMarkup`): a chapter is whatever the book's author wrote, and the patterns this
  // was made of began again from each `<` and ran to the end of it.
  const body = stripMarkup(html, {
    skip: new Set(['head', 'script', 'style']),
    tagText: (name) => (BLOCK.has(name) ? '\n\n' : name === 'br' ? ' ' : undefined),
    otherText: '',
    removedText: ' ',
  });
  return decodeEntities(body)
    .split(/\n\s*\n/)
    .map(squeeze)
    .filter((paragraph) => paragraph.length > 0)
    .flatMap(splitLong);
}

/**
 * A section's own heading, for saying where a passage came from: the
 * document `<title>` first, which is what a reader sees in the contents, and
 * a leading `<h1>`/`<h2>` for books that leave the title generic.
 */
export function sectionTitle(html: string): string | null {
  const heading = firstElementText(html, 'title') ?? firstElementText(html, 'h1') ?? firstElementText(html, 'h2');
  if (!heading || heading.length > MAX_HEADING_SOURCE) return null;
  const text = plainText(heading);
  return text.length > 0 && text.length <= 120 ? text : null;
}
