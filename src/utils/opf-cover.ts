/**
 * The cover's file, for an EPUB 2 book whose `<meta name="cover">` names an
 * `<item>` by its id.
 *
 * The id comes out of the book, so it is compared as text and never put into a
 * pattern: a pattern made from it let a crafted book run a regular expression
 * of its own choosing on the app's one thread. Each `<item>` tag is found with a
 * pattern of fixed shape, and its attributes are read one at a time.
 */
import { openingTags } from 'samwell-shared';

function attribute(tag: string, name: 'id' | 'href'): string | null {
  return new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(tag)?.[1] ?? null;
}

/** The `href` of the manifest item with this id, or null. */
export function coverHrefById(opf: string, coverId: string): string | null {
  for (const tag of openingTags(opf, 'item')) {
    if (attribute(tag, 'id') === coverId) return attribute(tag, 'href');
  }
  return null;
}
