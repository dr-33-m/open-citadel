import { desc } from 'drizzle-orm';
import * as Linking from 'expo-linking';

import { db } from '@/db/client';
import { goals } from '@/db/schema';
import type { CompassTodayProps } from '@/features/widgets/layouts/compass-today';
import { compassToday, goalSegments } from '@/features/widgets/utils/compass-today';
import { goalOutcome } from '@/services/consistency';
import { readGoals } from '@/stores/compass';
import { addDaysYmd, localDayString } from '@/utils/day';
import { midnightIn } from '@/services/widgets/reading-days';

/** Rows handed over; the large widget draws the most, five. */
const MAX_ROWS = 5;

/**
 * Today's habits across every active goal, and the main goal's progress,
 * for now and for tomorrow from midnight (when every tick clears).
 */
export async function compassTodayTimeline(mode: 'dark' | 'light') {
  const url = Linking.createURL('/widget/compass');
  const active = db.select().from(goals).orderBy(desc(goals.createdAt)).all().filter((goal) => goal.status === 'ACTIVE');
  if (active.length === 0) {
    const props: CompassTodayProps = { mode, hasGoals: false, done: 0, total: 0, rows: [], goal: null, url: Linking.createURL('/widget/samwell') };
    return [{ date: new Date(), props }];
  }

  const data = readGoals(active.map((goal) => goal.id));
  const trackables = [...data.values()].flatMap((entry) => entry.views);
  const logs = new Map([...data.values()].flatMap((entry) => [...entry.logsByTrackable]));

  const main = active.find((goal) => goal.isPrimary) ?? active[0];
  const mainData = data.get(main.id);
  const outcome = mainData ? goalOutcome(main, mainData.views, mainData.logsByTrackable) : null;
  const goal = {
    title: main.title,
    value: outcome ? Math.round(outcome.value) : null,
    ...(outcome ? goalSegments(outcome.value, outcome.target) : { total: 0, filled: 0 }),
  };

  const today = localDayString();
  return [0, 1].map((ahead) => {
    const { rows, done, total } = compassToday(trackables, logs, addDaysYmd(today, ahead));
    const props: CompassTodayProps = { mode, hasGoals: true, done, total, rows: rows.slice(0, MAX_ROWS), goal, url };
    return { date: ahead === 0 ? new Date() : midnightIn(ahead), props };
  });
}
