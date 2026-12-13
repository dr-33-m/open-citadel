import React from 'react';

import { PlansSheetHost, type PlansSheetHandle } from '@/features/billing/components/plans-sheet';
import { MemoryPitch } from '@/features/samwell-memory/components/memory-pitch';
import { MEMORY_PITCH } from '@/features/samwell-memory/utils/memory-pitch';

/**
 * The pitch and the plans it opens. A container, so the sheet opening redraws
 * this and not the page round it. A plan bought here needs no telling anybody:
 * the subscription store turns active and the page swaps this for the list.
 */
export function MemoryPaywall() {
  const plans = React.useRef<PlansSheetHandle>(null);
  const open = React.useCallback(() => plans.current?.open(), []);

  return (
    <>
      <MemoryPitch onGet={open} />
      <PlansSheetHost ref={plans} line={MEMORY_PITCH.wall} />
    </>
  );
}
