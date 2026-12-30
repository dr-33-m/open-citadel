/**
 * Keeps the Home Screen widgets current: Continue reading, Reading days,
 * A line you kept, Compass today and Ask Samwell.
 *
 * A widget cannot read the app's database or its files. It is drawn by the
 * system from the last props the app handed over, so the app has to push
 * fresh ones whenever what they show may have changed. That is cheap but not
 * free (WidgetKit budgets reloads), so `syncWidgets` is called on the few
 * occasions that matter (launch, leaving the app, a theme change; see
 * `features/widgets/hooks/use-widget-sync`) and skips a widget whose props
 * have not changed since the last push.
 *
 * Widgets that must change while the app is shut are pushed as timelines:
 * Reading days and Compass roll over at midnight, A line you kept turns every
 * few hours. Each widget's props are built in its own file here.
 *
 * Both platforms get the same props. Where they go is `push`: expo-widgets
 * on iOS, the app's own Glance widgets on Android (`modules/citadel-widgets`:
 * expo-widgets 58 draws Android too, but from one snapshot, not a timeline).
 */
import * as Linking from 'expo-linking';

import { reportHandled } from '@/lib/observe';
import { compassTodayTimeline } from '@/services/widgets/compass-today';
import { bookInHand, continueReadingProps } from '@/services/widgets/continue-reading';
import { lineYouKeptTimeline } from '@/services/widgets/line-you-kept';
import { pushTimeline, WIDGETS_SUPPORTED, type Timeline, type WidgetName } from '@/services/widgets/push';
import { readingDaysTimeline } from '@/services/widgets/reading-days';
import { useSettingsStore } from '@/stores/settings';

/** What was last pushed to each widget, so an unchanged widget is not reloaded. */
const lastPushed: Record<string, string> = {};

/** True when `props` differ from the last push under `key`, and records them. */
function changed(key: string, props: unknown): boolean {
  const json = JSON.stringify(props);
  if (lastPushed[key] === json) return false;
  lastPushed[key] = json;
  return true;
}

/**
 * Pushes a timeline when its contents changed. Keyed on the props, not the
 * entry dates, which move every call; a highlight timeline whose turns moved
 * on by one is a change, and is pushed.
 */
function pushIfChanged<N extends WidgetName>(name: N, timeline: Timeline<N>) {
  if (changed(name, timeline.map((entry) => entry.props))) pushTimeline(name, timeline);
}

/** Runs one widget's push, so one failing widget never holds up the rest. */
async function guarded(name: string, push: () => Promise<void>): Promise<void> {
  try {
    await push();
  } catch (error) {
    reportHandled(`widgets.${name}`, error);
  }
}

/** Pushes every widget's current state. Safe to call often; unchanged widgets are left alone. */
export async function syncWidgets(): Promise<void> {
  if (!WIDGETS_SUPPORTED) return;
  const mode = useSettingsStore.getState().theme;
  const book = await bookInHand().catch((error: unknown) => {
    reportHandled('widgets.book', error);
    return null;
  });
  const now = () => new Date();

  await guarded('continue-reading', async () => pushIfChanged('ContinueReading', [{ date: now(), props: await continueReadingProps(mode, book) }]));
  await guarded('ask-samwell', async () =>
    pushIfChanged('AskSamwell', [{ date: now(), props: { mode, title: book?.title ?? '', url: Linking.createURL('/widget/samwell') } }]),
  );
  await guarded('reading-days', async () => pushIfChanged('ReadingDays', await readingDaysTimeline(mode)));
  await guarded('line-you-kept', async () => pushIfChanged('LineYouKept', await lineYouKeptTimeline(mode)));
  await guarded('compass-today', async () => pushIfChanged('CompassToday', await compassTodayTimeline(mode)));
}
