import { gte } from 'drizzle-orm';
import * as Linking from 'expo-linking';

import { db } from '@/db/client';
import { readingDays } from '@/db/schema';
import type { ReadingDaysProps } from '@/features/widgets/layouts/reading-days';
import { readingWeek, totalsByDay } from '@/features/widgets/utils/reading-week';
import { addDaysYmd, localDayString } from '@/utils/day';

/** Local midnight `days` from now, when a timeline entry for that day takes over. */
export function midnightIn(days: number): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
}

/**
 * Three entries, for now and the next two midnights. The strip has to roll
 * over at midnight even if the app is not opened, and today has to turn into
 * yesterday without anyone telling it.
 */
export async function readingDaysTimeline(mode: 'dark' | 'light') {
  const today = localDayString();
  const rows = await db
    .select({ day: readingDays.day, progressDelta: readingDays.progressDelta })
    .from(readingDays)
    .where(gte(readingDays.day, addDaysYmd(today, -7)));
  const totals = totalsByDay(rows);
  const url = Linking.createURL('/');

  return [0, 1, 2].map((ahead) => {
    const { count, week } = readingWeek(totals, addDaysYmd(today, ahead));
    const props: ReadingDaysProps = { mode, count, week, url };
    return { date: ahead === 0 ? new Date() : midnightIn(ahead), props };
  });
}
