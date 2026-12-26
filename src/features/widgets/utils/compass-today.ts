/**
 * What the Compass today widget says: the habits that belong to today, each
 * with what has been logged for it, and how many are done.
 *
 * Not the log deck's `dueOn`, which drops a habit the moment it is answered.
 * The widget keeps answered habits on the list, ticked, so "2 of 4 done"
 * has its four. A habit counts as today's when its fixed schedule falls on
 * today, or, for a weekly or monthly target, when its period still wants
 * more or it was logged today. That is the deck's own rule for flexible
 * habits, so a target met on Tuesday does not hang about all week.
 */
import { isLogSatisfying } from '@/services/measurement';
import { dueOn, expandOccurrences, isFlexible, isPausedOn, type LogView, type TrackableView } from '@/services/occurrences';
import type { Ymd } from '@/utils/day';

/** What sits at the right of a habit's row. */
export type TodayMark =
  | { kind: 'check'; done: boolean }
  | { kind: 'count'; text: string }
  | { kind: 'rating'; value: number; max: number };

export type TodayRow = {
  id: string;
  /** `HH:MM`, or empty for a habit with no time. */
  time: string;
  title: string;
  done: boolean;
  mark: TodayMark;
};

export type CompassToday = { rows: TodayRow[]; done: number; total: number };

/** Most rating boxes drawn: a 1 to 10 scale still fits a row. */
const MAX_RATING_BOXES = 10;

function isLive(trackable: TrackableView, day: Ymd): boolean {
  if (trackable.status !== 'ACTIVE') return false;
  if (day < trackable.startDate || day > trackable.endDate) return false;
  return !isPausedOn(day, trackable.pauses);
}

function belongsToToday(trackable: TrackableView, logs: LogView[], today: Ymd, logged: boolean): boolean {
  if (logged) return true;
  if (isFlexible(trackable.schedule)) return dueOn(today, [trackable], new Map([[trackable.id, logs]])).length > 0;
  return (
    expandOccurrences({
      schedule: trackable.schedule,
      startDate: trackable.startDate,
      endDate: trackable.endDate,
      pauses: trackable.pauses,
      range: { from: today, to: today },
    }).length > 0
  );
}

function markFor(trackable: TrackableView, log: LogView | undefined, done: boolean): TodayMark {
  const { measurement } = trackable;
  switch (measurement.type) {
    case 'COMPLETION':
      return { kind: 'check', done };
    case 'RATING':
      return {
        kind: 'rating',
        value: log?.value ?? 0,
        max: Math.min(MAX_RATING_BOXES, Math.max(1, measurement.max)),
      };
    default:
      return { kind: 'count', text: `${log?.value ?? 0} / ${measurement.target} ${measurement.unit}` };
  }
}

/** Timed habits first in clock order, untimed after; then by title. */
function byTime(a: TodayRow, b: TodayRow): number {
  if (a.time !== b.time) {
    if (!a.time) return 1;
    if (!b.time) return -1;
    return a.time < b.time ? -1 : 1;
  }
  return a.title.localeCompare(b.title);
}

export function compassToday(
  trackables: readonly TrackableView[],
  logsByTrackable: ReadonlyMap<string, LogView[]>,
  today: Ymd,
): CompassToday {
  const rows: TodayRow[] = [];
  for (const trackable of trackables) {
    if (!isLive(trackable, today)) continue;
    const logs = logsByTrackable.get(trackable.id) ?? [];
    // The last log of a day is the one the day reads as.
    const log = logs.filter((entry) => entry.date === today).at(-1);
    if (!belongsToToday(trackable, logs, today, !!log)) continue;
    const done = !!log && isLogSatisfying(log, trackable.measurement);
    rows.push({
      id: trackable.id,
      time: trackable.timeOfDay ?? '',
      title: trackable.title,
      done,
      mark: markFor(trackable, log, done),
    });
  }
  rows.sort(byTime);
  return { rows, done: rows.filter((row) => row.done).length, total: rows.length };
}

/** Most squares in the main goal's bar; a larger target is drawn to scale. */
const MAX_SEGMENTS = 20;

/** The main goal's bar: one square per unit up to twenty, and how many are filled. */
export function goalSegments(value: number, target: number): { total: number; filled: number } {
  if (target <= 0) return { total: 0, filled: 0 };
  const total = Math.min(MAX_SEGMENTS, Math.ceil(target));
  const filled = Math.max(0, Math.min(total, Math.floor((value / target) * total)));
  return { total, filled };
}
