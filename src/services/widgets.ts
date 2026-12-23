/**
 * Keeps the Home Screen widgets current: Continue reading and Reading days.
 *
 * A widget cannot read the app's database or its files. It is drawn by the
 * system from the last props the app handed over, so the app has to push a
 * fresh snapshot whenever what they show may have changed. That is cheap but
 * not free (WidgetKit budgets reloads), so `syncWidgets` is called on the few
 * occasions that matter (launch, leaving the app, a theme change; see
 * `features/widgets/hooks/use-widget-sync`) and skips a widget whose props
 * have not changed since the last push.
 *
 * Reading days is pushed as a timeline, not a snapshot: three entries, for
 * now and the next two midnights. The week strip has to roll over at
 * midnight even if the app is not opened, and today has to turn from "read"
 * into yesterday without anyone telling it.
 *
 * iOS only for now. On Android `expo-widgets` is a stub, so this is a no-op.
 */
import { and, desc, eq, gte, ne, or, isNull } from 'drizzle-orm';
import * as Linking from 'expo-linking';
import { copyAsync, deleteAsync, getInfoAsync, readDirectoryAsync } from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { widgetsDirectory } from 'expo-widgets';
import { Platform } from 'react-native';

import { db } from '@/db/client';
import { books, readingDays, readingProgress } from '@/db/schema';
import { continueReadingWidget, type ContinueReadingProps } from '@/features/widgets/layouts/continue-reading';
import { readingDaysWidget, type ReadingDaysProps } from '@/features/widgets/layouts/reading-days';
import { readingRun, runCaption, totalsByDay } from '@/features/widgets/utils/reading-run';
import { reportHandled } from '@/lib/observe';
import { useSettingsStore } from '@/stores/settings';
import { addDaysYmd, localDayString } from '@/utils/day';

/** A book left this close to its end is finished, and stops being the one in hand. */
const FINISHED_AT = 0.995;
/** Enough history for any run worth counting, without reading every row ever written. */
const HISTORY_DAYS = 400;
const COVER_PREFIX = 'cover-';
/**
 * Width of the shared cover, in pixels. WidgetKit refuses to archive a widget
 * holding an image larger than the widget itself (a 992x1586 EPUB cover
 * turned the small widget into an error box), and the largest cover drawn is
 * 88pt wide in the medium widget, 264px at 3x.
 */
const COVER_WIDTH = 300;

/** What was last pushed to each widget, so an unchanged widget is not reloaded. */
const lastPushed: Record<string, string> = {};

function widgetsFolder(): string | null {
  if (!widgetsDirectory) return null;
  return widgetsDirectory.endsWith('/') ? widgetsDirectory : `${widgetsDirectory}/`;
}

/**
 * A copy of the cover where the widget can see it. The app's own covers live
 * in its Documents folder, which the widget extension cannot open, so the one
 * cover in use is copied into the shared app-group folder, scaled down to
 * what a widget can hold, and any earlier one deleted. Remote covers are left
 * out: the widget draws a plain cover.
 */
async function shareCover(bookId: string, coverUrl: string | null): Promise<string | null> {
  const folder = widgetsFolder();
  if (!folder || !coverUrl?.startsWith('file://')) return null;
  // The width is in the name, so a change to it replaces covers shared before.
  const name = `${COVER_PREFIX}${bookId}-${COVER_WIDTH}.jpg`;
  const target = `${folder}${name}`;

  if (!(await getInfoAsync(target)).exists) {
    if (!(await getInfoAsync(coverUrl)).exists) return null;
    const image = await ImageManipulator.manipulate(coverUrl).resize({ width: COVER_WIDTH }).renderAsync();
    const scaled = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
    await copyAsync({ from: scaled.uri, to: target });
    await deleteAsync(scaled.uri, { idempotent: true });
  }
  for (const file of await readDirectoryAsync(folder)) {
    if (file.startsWith(COVER_PREFIX) && file !== name) await deleteAsync(`${folder}${file}`, { idempotent: true });
  }
  return target;
}

async function continueReadingProps(mode: 'dark' | 'light'): Promise<ContinueReadingProps> {
  const [row] = await db
    .select({
      id: books.id,
      title: books.title,
      author: books.author,
      coverUrl: books.coverUrl,
      percentage: readingProgress.percentage,
    })
    .from(readingProgress)
    .innerJoin(books, eq(books.id, readingProgress.bookId))
    .where(and(eq(books.kind, 'book'), or(isNull(books.status), ne(books.status, 'archived'))))
    .orderBy(desc(readingProgress.updatedAt))
    .limit(1);

  if (!row || row.percentage >= FINISHED_AT) {
    return { mode, empty: true, title: '', author: '', percent: 0, coverUri: null, url: Linking.createURL('/') };
  }
  return {
    mode,
    empty: false,
    title: row.title,
    author: row.author,
    percent: Math.max(0, Math.min(100, Math.round(row.percentage * 100))),
    coverUri: await shareCover(row.id, row.coverUrl),
    url: Linking.createURL(`/reader/${row.id}`),
  };
}

/** Local midnight `days` from now, when a timeline entry for that day takes over. */
function midnightIn(days: number): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
}

async function readingDaysTimeline(mode: 'dark' | 'light') {
  const today = localDayString();
  const rows = await db
    .select({ day: readingDays.day, progressDelta: readingDays.progressDelta })
    .from(readingDays)
    .where(gte(readingDays.day, addDaysYmd(today, -HISTORY_DAYS)));
  const totals = totalsByDay(rows);
  const url = Linking.createURL('/');

  return [0, 1, 2].map((ahead) => {
    const { run, week } = readingRun(totals, addDaysYmd(today, ahead));
    const props: ReadingDaysProps = { mode, run, caption: runCaption(run), week, url };
    return { date: ahead === 0 ? new Date() : midnightIn(ahead), props };
  });
}

/** True when `props` differ from the last push under `key`, and records them. */
function changed(key: string, props: unknown): boolean {
  const json = JSON.stringify(props);
  if (lastPushed[key] === json) return false;
  lastPushed[key] = json;
  return true;
}

/** Pushes both widgets' current state. Safe to call often; unchanged widgets are left alone. */
export async function syncWidgets(): Promise<void> {
  if (Platform.OS !== 'ios') return;
  const mode = useSettingsStore.getState().theme;
  try {
    const reading = await continueReadingProps(mode);
    if (changed('ContinueReading', reading)) continueReadingWidget.updateSnapshot(reading);

    const timeline = await readingDaysTimeline(mode);
    // Keyed on the days' contents, not the entry dates, which move every call.
    if (changed('ReadingDays', timeline.map((entry) => entry.props))) readingDaysWidget.updateTimeline(timeline);
  } catch (error) {
    reportHandled('widgets', error);
  }
}
