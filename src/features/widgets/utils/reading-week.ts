/**
 * What the Reading days widget says: how many of the last seven days were
 * read, and which.
 *
 * A count of seven rather than a run of days in a row: one missed day does
 * not wipe the figure back to nothing, and the strip under it shows the
 * shape of the week the figure came from.
 *
 * Built on `services/reading-day`, the same rule the Timeline calendar dots
 * by, so the widget and the app can never disagree about whether a day was
 * read. A day counts on progress through a book, not on notes taken.
 */
import { didReadOn } from '@/services/reading-day';
import { addDaysYmd, type Ymd } from '@/utils/day';

/**
 * One square of the strip. Today is told apart whether read or not: read, it
 * is the gold square; still open, it is outlined rather than drawn as missed.
 */
export type WeekDayState = 'read' | 'missed' | 'today-read' | 'today-open';

export type ReadingWeek = {
  /** Read days among the seven ending today. */
  count: number;
  /** The seven days ending today, oldest first. */
  week: WeekDayState[];
};

/**
 * The week for `today`, from each day's summed reading progress
 * (`reading_days.progress_delta` added up per day, as a fraction of a book).
 */
export function readingWeek(totals: Readonly<Record<Ymd, number>>, today: Ymd): ReadingWeek {
  const week: WeekDayState[] = [];
  for (let back = 6; back >= 0; back -= 1) {
    const ymd = addDaysYmd(today, -back);
    const read = didReadOn(totals[ymd] ?? 0);
    if (back === 0) week.push(read ? 'today-read' : 'today-open');
    else week.push(read ? 'read' : 'missed');
  }
  const count = week.filter((state) => state === 'read' || state === 'today-read').length;
  return { count, week };
}

/** Sums `reading_days` rows into a total per day. */
export function totalsByDay(rows: readonly { day: Ymd; progressDelta: number }[]): Record<Ymd, number> {
  const totals: Record<Ymd, number> = {};
  for (const row of rows) totals[row.day] = (totals[row.day] ?? 0) + row.progressDelta;
  return totals;
}
