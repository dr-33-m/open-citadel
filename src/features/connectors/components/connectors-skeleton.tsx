import React from 'react';

import { SkeletonBar, SkeletonGroup } from '@/components/skeletons/skeleton-group';

/** The list on its way: its line, then two cards at their drawn height. */
export function ConnectorsSkeleton() {
  return (
    <SkeletonGroup label="Loading connectors" className="gap-4">
      <SkeletonBar className="h-4 w-3/4" />
      <SkeletonBar className="h-28 w-full" />
      <SkeletonBar className="h-28 w-full" />
    </SkeletonGroup>
  );
}
