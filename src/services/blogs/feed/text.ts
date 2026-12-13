/**
 * Reading a post's HTML for a list: its plain text, a short summary, and the
 * first picture worth showing. Pure; the reader itself never sees this, it
 * gets the HTML.
 */
import { stripMarkup } from 'samwell-shared';

import { decodeEntities } from '@/utils/html-entities';
import { resolveUrl } from '@/utils/urls';

/** A list row's summary: a couple of lines, never a wall. */
export const SUMMARY_LENGTH = 280;

/** Tags whose content is never prose. */
const HIDDEN = new Set(['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'figcaption']);
/** Tags that end a line of text, so words either side of them do not run together. */
const BREAKS = new Set(['p', 'div', 'br', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'tr', 'td', 'th', 'section', 'article', 'figure', 'pre', 'hr']);

/** A fragment of HTML as one line of plain text. */
export function htmlToText(html: string): string {
  return decodeEntities(
    stripMarkup(html, { skip: HIDDEN, tagText: (name) => (BREAKS.has(name) ? ' ' : undefined), otherText: '', removedText: ' ' }),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

/** Plain text cut at a word to at most `max` characters, with an ellipsis when cut. */
export function summarize(text: string, max = SUMMARY_LENGTH): string | null {
  const value = text.trim();
  if (!value) return null;
  if (value.length <= max) return value;
  const cut = value.slice(0, max - 1);
  // Already at a word's end when the next character is a space.
  const lastSpace = value[max - 1] === ' ' ? cut.length : cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s.,;:!?-]+$/, '')}…`;
}

const IMG_SRC = /\bsrc\s*=\s*(["'])(.*?)\1/i;
/** An `<img>` longer than this is not a picture tag. */
const MAX_IMG_TAG = 4_000;

/**
 * The first image in a post, as an absolute address. Never an inline `data:`
 * image: those can be megabytes of base64, and have no business in a
 * database row or a list. Tracking pixels (1x1) are skipped too.
 */
export function firstImage(html: string | null, base: string | null): string | null {
  if (!html) return null;
  // Tag by tag, each looked at once: a pattern for "an img with a src" started again from each
  // `<img` and ran to the end of the post when there was none.
  const lower = html.toLowerCase();
  let at = 0;
  for (let seen = 0; seen < 5; ) {
    const open = lower.indexOf('<img', at);
    if (open === -1) return null;
    at = open + 4;
    if (/\w/.test(lower.charAt(at))) continue;
    const close = html.indexOf('>', open);
    if (close === -1) return null;
    at = close + 1;
    const tag = html.slice(open, close + 1);
    const match = tag.length <= MAX_IMG_TAG ? IMG_SRC.exec(tag) : null;
    if (!match) continue;
    seen += 1;
    const src = decodeEntities(match[2]);
    if (src.startsWith('data:')) continue;
    if (/\b(width|height)\s*=\s*["']?1["'\s>]/i.test(tag)) continue;
    const url = resolveUrl(src, base);
    if (url && /^https?:/i.test(url)) return url;
  }
  return null;
}
