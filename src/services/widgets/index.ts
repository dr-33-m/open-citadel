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
 * iOS only for now. On Android `expo-widgets` is a stub, so this is a no-op.
 */
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { askSamwellWidget } from '@/features/widgets/layouts/ask-samwell';
import { compassTodayWidget } from '@/features/widgets/layouts/compass-today';
import { continueReadingWidget } from '@/features/widgets/layouts/continue-reading';
import { lineYouKeptWidget } from '@/features/widgets/layouts/line-you-kept';
import { readingDaysWidget } from '@/features/widgets/layouts/reading-days';
import { reportHandled } from '@/lib/observe';
import { compassTodayTimeline } from '@/services/widgets/compass-today';
import { bookInHand, continueReadingProps } from '@/services/widgets/continue-reading';
import { lineYouKeptTimeline } from '@/services/widgets/line-you-kept';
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

type Timeline<P> = { date: Date; props: P }[];

/**
 * Pushes a timeline when its contents changed. Keyed on the props, not the
 * entry dates, which move every call; a highlight timeline whose turns moved
 * on by one is a change, and is pushed.
 */
function pushTimeline<P extends object>(key: string, widget: { updateTimeline: (entries: Timeline<P>) => void }, timeline: Timeline<P>) {
  if (changed(key, timeline.map((entry) => entry.props))) widget.updateTimeline(timeline);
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
  if (Platform.OS !== 'ios') return;
  const mode = useSettingsStore.getState().theme;
  const book = await bookInHand().catch((error: unknown) => {
    reportHandled('widgets.book', error);
    return null;
  });

  await guarded('continue-reading', async () => {
    const props = await continueReadingProps(mode, book);
    if (changed('ContinueReading', props)) continueReadingWidget.updateSnapshot(props);
  });
  await guarded('ask-samwell', async () => {
    const props = { mode, title: book?.title ?? '', url: Linking.createURL('/widget/samwell') };
    if (changed('AskSamwell', props)) askSamwellWidget.updateSnapshot(props);
  });
  await guarded('reading-days', async () => pushTimeline('ReadingDays', readingDaysWidget, await readingDaysTimeline(mode)));
  await guarded('line-you-kept', async () => pushTimeline('LineYouKept', lineYouKeptWidget, await lineYouKeptTimeline(mode)));
  await guarded('compass-today', async () => pushTimeline('CompassToday', compassTodayWidget, await compassTodayTimeline(mode)));
}
