import React from 'react';

import { useSettingsStore } from '@/stores/settings';

/** A plan bought from the wall is a plan to use: Samwell moves to the cloud. */
export function useStartInCloud() {
  const setSamwellMode = useSettingsStore((s) => s.setSamwellMode);
  return React.useCallback(() => void setSamwellMode('cloud'), [setSamwellMode]);
}
