import * as Linking from 'expo-linking';
import React from 'react';

import { composerInput } from '@/features/samwell/handles';
import { widgetPageOf, type WidgetPage } from '@/navigation/system-links';
import { useCompassStore } from '@/stores/compass';
import { HUB, useHubStore } from '@/stores/hub';
import { useSamwellUiStore } from '@/stores/samwell-ui';

/** Long enough for the pager to arrive on the Samwell page before the keyboard is asked for. */
const FOCUS_AFTER_MS = 600;

async function open(page: WidgetPage): Promise<void> {
  useHubStore.getState().goTo(HUB.samwell);
  if (page === 'samwell') {
    // A sheet left up from before would sit over the composer.
    const { sheet, closeSheet } = useSamwellUiStore.getState();
    if (sheet) closeSheet(sheet);
    setTimeout(() => composerInput.current?.focus(), FOCUS_AFTER_MS);
    return;
  }
  // Compass: the log deck when something is owed today, else the planner.
  const compass = useCompassStore.getState();
  if (!compass.isLoaded) await compass.loadCompass();
  useSamwellUiStore.getState().openSheet(useCompassStore.getState().due.length > 0 ? 'deck' : 'planner');
}

/**
 * A tap on the Ask Samwell or Compass today widget. Both open a page of the
 * hub's pager rather than a route, so `+native-intent` sends the router to
 * the hub and this turns the pager there and raises what the widget showed.
 * Mounted at the root once the database is open, which Compass reads.
 */
export function useWidgetLinks(ready: boolean): void {
  React.useEffect(() => {
    if (!ready) return undefined;
    const handle = (url: string | null) => {
      const page = widgetPageOf(url);
      if (page) void open(page);
    };
    void Linking.getInitialURL().then(handle);
    const subscription = Linking.addEventListener('url', ({ url }) => handle(url));
    return () => subscription.remove();
  }, [ready]);
}
