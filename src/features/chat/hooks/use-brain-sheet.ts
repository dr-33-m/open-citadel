import React from 'react';

import { useModelSheet } from '@/features/settings/hooks/use-model-sheet';
import { useModelStore } from '@/stores/model';

export type BrainSheetHandle = { open: () => void };

/**
 * Everything `BrainSheetHost` draws from: its own open state, raised through
 * the ref, and the phone's brains, so a choice made here is the one Settings
 * shows.
 */
export function useBrainSheetHost(ref: React.Ref<BrainSheetHandle>) {
  const device = useModelSheet();
  const { open } = device;
  React.useImperativeHandle(ref, () => ({ open }), [open]);

  const deleteModel = useModelStore((s) => s.deleteModel);
  // A swipe's reach point is its confirmation, as in Settings.
  const onDelete = React.useCallback((id: string) => void deleteModel(id), [deleteModel]);

  return { device, onDelete };
}
