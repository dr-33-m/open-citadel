import React from 'react';
import { AppState } from 'react-native';

import { syncWidgets } from '@/services/widgets';
import { useSettingsStore } from '@/stores/settings';

/**
 * Keeps the Home Screen widgets current (`services/widgets`).
 *
 * Mounted once at the root, once the database is open. It pushes on launch,
 * when the theme changes (the widgets wear it), and when the app goes to the
 * background: leaving the app is when someone looks at their Home Screen, and
 * by then the session's reading has been written. Nothing is pushed per page
 * turn, which would spend WidgetKit's reload budget on frames nobody sees.
 */
export function useWidgetSync(dbReady: boolean): void {
  const theme = useSettingsStore((s) => s.theme);

  React.useEffect(() => {
    if (!dbReady) return;
    void syncWidgets();
  }, [dbReady, theme]);

  React.useEffect(() => {
    if (!dbReady) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') void syncWidgets();
    });
    return () => subscription.remove();
  }, [dbReady]);
}
