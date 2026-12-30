/**
 * Android: the widgets are the app's own, drawn with Glance in
 * `modules/citadel-widgets`, because expo-widgets' Android side takes one
 * snapshot and no timeline, and Reading days and A line you kept change
 * without the app. They get the same props as the iOS ones, as a JSON
 * timeline, and run in the app's own process, so they can read its files
 * directly; images go in a folder of the app's own.
 */
import { requireOptionalNativeModule } from 'expo';
import { documentDirectory, makeDirectoryAsync } from 'expo-file-system/legacy';

import { reportHandled } from '@/lib/observe';

import type { Timeline, WidgetName } from './push';

export type { Timeline, WidgetName, WidgetProps } from './push';

type CitadelWidgetsModule = { update(name: string, entries: string): Promise<void> };

/** Absent in a build made before the module was added: widgets then stay as they were. */
const native = requireOptionalNativeModule<CitadelWidgetsModule>('CitadelWidgets');

export const WIDGETS_SUPPORTED = native !== null;

export function pushTimeline<N extends WidgetName>(name: N, timeline: Timeline<N>): void {
  const entries = timeline.map((entry) => ({ at: entry.date.getTime(), props: entry.props }));
  native?.update(name, JSON.stringify(entries)).catch((error: unknown) => reportHandled(`widgets.${name}`, error));
}

let folder: string | null = null;

export async function widgetFolder(): Promise<string | null> {
  if (folder) return folder;
  if (!documentDirectory) return null;
  const path = `${documentDirectory}widgets/`;
  await makeDirectoryAsync(path, { intermediates: true });
  folder = path;
  return folder;
}
