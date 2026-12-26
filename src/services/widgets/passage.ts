import { bookTextDriver } from '@/services/book-text/driver';
import { readableExtent } from '@/services/book-text/extent';
import { paragraphsBetween, sectionsOf } from '@/services/book-text/store';
import type { SpineLocator } from '@/services/epub-spine';
import { passageAround, type Passage } from '@/features/widgets/utils/passage';

/** Characters fetched either side of the mark; more than the widget keeps. */
const REACH = 700;

/**
 * The lines around where the reader stopped in a book, from the book's text
 * index. Null when the book is not indexed yet (the index fills in the
 * background, `useReadingIndex`), has no saved position, or the position
 * cannot be placed: the widget then draws the cover instead.
 */
export async function passageAt(bookId: string, locatorJson: string | null): Promise<Passage | null> {
  if (!locatorJson) return null;
  let locator: SpineLocator;
  try {
    locator = JSON.parse(locatorJson) as SpineLocator;
  } catch {
    return null;
  }

  const driver = await bookTextDriver();
  const sections = await sectionsOf(driver, bookId);
  if (sections.length === 0) return null;
  const extent = readableExtent(sections, locator);
  const section = sections.find((entry) => entry.index === extent.lastSection);
  if (!section) return null;

  const cursor = Number.isFinite(extent.lastSectionChars) ? extent.lastSectionChars : section.chars;
  const paragraphs = await paragraphsBetween(driver, bookId, section.index, cursor - REACH, cursor + REACH);
  return passageAround(paragraphs, cursor);
}
