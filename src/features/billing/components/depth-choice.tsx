import React from 'react';

import { ChoiceChips } from '@/components/choice-chips';
import { InfoSheet } from '@/components/info-sheet';
import { DEPTH_CHOICES, DEPTH_INFO, DEPTH_LABEL } from '@/features/billing/utils/depth-copy';
import type { Depth } from 'samwell-shared';

export interface DepthChoiceProps {
  value: Depth;
  onChange: (depth: Depth) => void;
  /** Drawn inside another sheet: what each one's "i" opens then rises over it instead of replacing it. */
  nested?: boolean;
}

/**
 * How hard he thinks: Everyday or Deep. The same chips as the reading voice's
 * versions, with the same circled "i" for what each is for, so the page shows
 * the choice and its cost and nothing more until somebody asks.
 */
export function DepthChoice({ value, onChange, nested = false }: DepthChoiceProps) {
  // Which one's sheet, kept while it slides away so its words do not vanish.
  const [sheet, setSheet] = React.useState<{ depth: Depth; open: boolean } | null>(null);
  const openInfo = React.useCallback((depth: Depth) => setSheet({ depth, open: true }), []);
  const closeInfo = React.useCallback(() => setSheet((shown) => (shown ? { ...shown, open: false } : shown)), []);

  return (
    <>
      <ChoiceChips label={DEPTH_LABEL} choices={DEPTH_CHOICES} value={value} onChange={onChange} onInfo={openInfo} gutter="none" fill />
      <InfoSheet visible={sheet?.open ?? false} onClose={closeInfo} info={sheet ? DEPTH_INFO[sheet.depth] : null} nested={nested} />
    </>
  );
}
