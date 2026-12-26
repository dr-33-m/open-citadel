import { and, desc, eq, isNull, ne, or } from 'drizzle-orm';
import * as Linking from 'expo-linking';

import { db } from '@/db/client';
import { books, readingProgress } from '@/db/schema';
import type { ContinueReadingProps } from '@/features/widgets/layouts/continue-reading';
import { shareCover } from '@/services/widgets/cover';
import { passageAt } from '@/services/widgets/passage';
import { reportHandled } from '@/lib/observe';

/** A book left this close to its end is finished, and stops being the one in hand. */
const FINISHED_AT = 0.995;

/** The book in hand: the most recently read book not yet finished or archived. */
export async function bookInHand() {
  const [row] = await db
    .select({
      id: books.id,
      title: books.title,
      author: books.author,
      coverUrl: books.coverUrl,
      percentage: readingProgress.percentage,
      locator: readingProgress.locator,
    })
    .from(readingProgress)
    .innerJoin(books, eq(books.id, readingProgress.bookId))
    .where(and(eq(books.kind, 'book'), or(isNull(books.status), ne(books.status, 'archived'))))
    .orderBy(desc(readingProgress.updatedAt))
    .limit(1);
  return row && row.percentage < FINISHED_AT ? row : null;
}

export type BookInHand = NonNullable<Awaited<ReturnType<typeof bookInHand>>>;

export async function continueReadingProps(mode: 'dark' | 'light', book: BookInHand | null): Promise<ContinueReadingProps> {
  if (!book) {
    return { mode, empty: true, title: '', author: '', percent: 0, coverUri: null, before: '', after: '', url: Linking.createURL('/') };
  }
  // The passage is a nicety: a book the index cannot place still gets its cover.
  const passage = await passageAt(book.id, book.locator).catch((error: unknown) => {
    reportHandled('widgets.passage', error);
    return null;
  });
  return {
    mode,
    empty: false,
    title: book.title,
    author: book.author,
    percent: Math.max(0, Math.min(100, Math.round(book.percentage * 100))),
    coverUri: await shareCover(book.id, book.coverUrl),
    before: passage?.before ?? '',
    after: passage?.after ?? '',
    url: Linking.createURL(`/reader/${book.id}`),
  };
}
