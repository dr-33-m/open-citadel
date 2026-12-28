/**
 * iOS: widgets are expo-widgets' (`features/widgets/layouts`), drawn by the
 * widget extension from the props handed over here. Images go through the
 * shared app-group folder, the only one the extension can open.
 */
import { widgetsDirectory } from 'expo-widgets';

import { askSamwellWidget } from '@/features/widgets/layouts/ask-samwell';
import { compassTodayWidget } from '@/features/widgets/layouts/compass-today';
import { continueReadingWidget } from '@/features/widgets/layouts/continue-reading';
import { lineYouKeptWidget } from '@/features/widgets/layouts/line-you-kept';
import { readingDaysWidget } from '@/features/widgets/layouts/reading-days';

import type { Timeline, WidgetName } from './push';

export type { Timeline, WidgetName, WidgetProps } from './push';

export const WIDGETS_SUPPORTED = true;

const widgets = {
  ContinueReading: continueReadingWidget,
  ReadingDays: readingDaysWidget,
  LineYouKept: lineYouKeptWidget,
  CompassToday: compassTodayWidget,
  AskSamwell: askSamwellWidget,
};

export function pushTimeline<N extends WidgetName>(name: N, timeline: Timeline<N>): void {
  // Each widget object is typed by its own props; the map above loses which is which.
  (widgets[name] as { updateTimeline: (entries: Timeline<N>) => void }).updateTimeline(timeline);
}

export async function widgetFolder(): Promise<string | null> {
  if (!widgetsDirectory) return null;
  return widgetsDirectory.endsWith('/') ? widgetsDirectory : `${widgetsDirectory}/`;
}
