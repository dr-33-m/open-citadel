import React from 'react';

import { ChoiceChips } from '@/components/choice-chips';
import { useSettingsStore } from '@/stores/settings';

const RATES = [0.75, 1, 1.25, 1.5, 2];
const CHOICES = RATES.map((rate) => ({ value: rate, label: `${rate}×` }));

/** Reading speed in one row, for a cloud voice that takes one. */
export function SpeedChips() {
  const rate = useSettingsStore((s) => s.ttsRate);
  const setRate = useSettingsStore((s) => s.setTtsRate);
  // A saved speed these stops do not have shows as the nearest one.
  const nearest = RATES.reduce((best, next) => (Math.abs(next - rate) < Math.abs(best - rate) ? next : best));

  return (
    <ChoiceChips label="SPEED" choices={CHOICES} value={nearest} onChange={setRate} gutter="none" fill />
  );
}
