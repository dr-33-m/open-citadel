/**
 * How a widget's state reaches the platform, one file per platform:
 * `push.ios.ts` hands it to expo-widgets, `push.android.ts` to the app's own
 * Glance widgets (`modules/citadel-widgets`). This file is the fallback for
 * the rest (web), where there are no widgets, and the shared types.
 */
import type { AskSamwellProps } from '@/features/widgets/layouts/ask-samwell';
import type { CompassTodayProps } from '@/features/widgets/layouts/compass-today';
import type { ContinueReadingProps } from '@/features/widgets/layouts/continue-reading';
import type { LineYouKeptProps } from '@/features/widgets/layouts/line-you-kept';
import type { ReadingDaysProps } from '@/features/widgets/layouts/reading-days';

/** Every widget, by the name both platforms register it under, and what it is drawn from. */
export type WidgetProps = {
  ContinueReading: ContinueReadingProps;
  ReadingDays: ReadingDaysProps;
  LineYouKept: LineYouKeptProps;
  CompassToday: CompassTodayProps;
  AskSamwell: AskSamwellProps;
};

export type WidgetName = keyof WidgetProps;

/** What a widget shows from `date` on. A snapshot is a timeline of one entry. */
export type Timeline<N extends WidgetName> = { date: Date; props: WidgetProps[N] }[];

/** Whether this platform has widgets at all. */
export const WIDGETS_SUPPORTED = false;

export function pushTimeline<N extends WidgetName>(_name: N, _timeline: Timeline<N>): void {}

/** A folder the widgets can read images from, with a trailing slash; null where there is none. */
export async function widgetFolder(): Promise<string | null> {
  return null;
}
