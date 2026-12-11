import React from 'react';

import { ChoiceChips } from '@/components/choice-chips';
import { useSettingsStore } from '@/stores/settings';

const RATES: readonly number[] = [0.5, 0.75, 1, 1.25, 1.5, 2];

/**
 * Reading speed in one row of chips, for every kind of voice that takes one.
 * `rates` narrows the stops for a voice that cannot read at all of them.
 */
export function SpeedChips({ rates = RATES }: { rates?: readonly number[] }) {
  const rate = useSettingsStore((s) => s.ttsRate);
  const setRate = useSettingsStore((s) => s.setTtsRate);
  // A saved speed these stops do not have shows as the nearest one.
  const nearest = rates.reduce((best, next) => (Math.abs(next - rate) < Math.abs(best - rate) ? next : best));
  const choices = rates.map((value) => ({ value, label: `${value}×` }));

  return <ChoiceChips label="SPEED" choices={choices} value={nearest} onChange={setRate} gutter="none" fill />;
}
