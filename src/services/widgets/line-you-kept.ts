import { desc, eq, sql } from 'drizzle-orm';
import * as Linking from 'expo-linking';

import { db } from '@/db/client';
import { books, highlights } from '@/db/schema';
import type { LineYouKeptProps } from '@/features/widgets/layouts/line-you-kept';
import { highlightTurns } from '@/features/widgets/utils/highlight-rotation';

/** Highlights drawn from: the most recent, which are the ones still on the reader's mind. */
const POOL = 60;
/** Shorter is a word or two, not a line; longer will not fit even the large widget. */
const MIN_CHARS = 30;
const MAX_CHARS = 420;

/**
 * A day of turns through the reader's highlights, one every few hours
 * (`highlight-rotation`), each opening the book at its line. A single empty
 * entry when nothing has been highlighted yet.
 */
export async function lineYouKeptTimeline(mode: 'dark' | 'light') {
  const rows = await db
    .select({
      id: highlights.id,
      bookId: highlights.bookId,
      text: highlights.text,
      chapter: highlights.chapter,
      locator: highlights.locator,
      color: highlights.color,
      title: books.title,
    })
    .from(highlights)
    .innerJoin(books, eq(books.id, highlights.bookId))
    .where(sql`length(${highlights.text}) between ${MIN_CHARS} and ${MAX_CHARS}`)
    .orderBy(desc(highlights.createdAt))
    .limit(POOL);

  const now = new Date();
  const turns = highlightTurns(rows, now);
  if (turns.length === 0) {
    const empty: LineYouKeptProps = { mode, empty: true, text: '', title: '', chapter: '', url: Linking.createURL('/') };
    return [{ date: now, props: empty }];
  }
  return turns.map(({ date, item }) => {
    const url = Linking.createURL(`/reader/${item.bookId}`, item.locator ? { queryParams: { locator: item.locator } } : undefined);
    const props: LineYouKeptProps = {
      mode,
      empty: false,
      text: item.text.replace(/\s+/g, ' ').trim(),
      title: item.title,
      chapter: item.chapter ?? '',
      url,
    };
    return { date, props };
  });
}
