/**
 * What the Reading days widget says: how many days in a row, and the week.
 *
 * Built on `services/reading-day`, the same rule the Timeline calendar dots
 * by, so the widget and the app can never disagree about whether a day was
 * read. A day counts on progress through a book, not on notes taken.
 *
 * Today is special in one way: a day that has not been read *yet* has not
 * been missed. Until midnight the run is still alive and counts up to
 * yesterday; reading today extends it. So the widget at 7am after a good
 * week says "6 in a row", not "0".
 */
import { didReadOn, readingDotStrength } from '@/services/reading-day';
import { addDaysYmd, parseYmd, type Ymd } from '@/utils/day';

/** One square of the week strip. `today` is a day still open. */
export type WeekDayState = 'read' | 'missed' | 'today';

export type WeekDay = {
  /** Single-letter weekday of this day (the strip is the last seven days, so it starts wherever today does). */
  initial: string;
  state: WeekDayState;
  /** 0.2..1 for a read day, from how much was read; 1 otherwise. */
  strength: number;
};

export type ReadingRun = {
  /** Consecutive read days ending today, or yesterday if today is still open. */
  run: number;
  /** Whether today has been read already. */
  readToday: boolean;
  /** The seven days ending today, oldest first. */
  week: WeekDay[];
};

const INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Longest run worth walking back. Past a year the figure is still right enough to say. */
const MAX_RUN = 366;

function weekdayInitial(ymd: Ymd): string {
  const { year, month, day } = parseYmd(ymd);
  return INITIALS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
}

/**
 * The run and week for `today`, from each day's summed reading progress
 * (`reading_days.progress_delta` added up per day, as a fraction of a book).
 */
export function readingRun(totals: Readonly<Record<Ymd, number>>, today: Ymd): ReadingRun {
  const readOn = (ymd: Ymd) => didReadOn(totals[ymd] ?? 0);
  const readToday = readOn(today);

  let run = 0;
  let cursor = readToday ? today : addDaysYmd(today, -1);
  while (run < MAX_RUN && readOn(cursor)) {
    run += 1;
    cursor = addDaysYmd(cursor, -1);
  }

  const week: WeekDay[] = [];
  for (let back = 6; back >= 0; back -= 1) {
    const ymd = addDaysYmd(today, -back);
    const total = totals[ymd] ?? 0;
    const state: WeekDayState = readOn(ymd) ? 'read' : ymd === today ? 'today' : 'missed';
    week.push({ initial: weekdayInitial(ymd), state, strength: readingDotStrength(total) });
  }

  return { run, readToday, week };
}

/** Sums `reading_days` rows into a total per day. */
export function totalsByDay(rows: readonly { day: Ymd; progressDelta: number }[]): Record<Ymd, number> {
  const totals: Record<Ymd, number> = {};
  for (const row of rows) totals[row.day] = (totals[row.day] ?? 0) + row.progressDelta;
  return totals;
}

/** The line under the figure. */
export function runCaption(run: number): string {
  if (run === 0) return 'Start a run today';
  return run === 1 ? 'day in a row' : 'days in a row';
}
