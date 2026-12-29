import React from 'react';

import { useBrainSheetHost, type BrainSheetHandle } from '@/features/chat/hooks/use-brain-sheet';
import { ModelPickerSheet } from '@/features/settings/components/model-picker-sheet';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

interface BrainSheetHostProps {
  ref: React.Ref<BrainSheetHandle>;
}

/**
 * The picker of on-device brains for the composer's toolbox, holding its own
 * open state and opened through a ref (`useBrainSheetHost`), so raising it
 * redraws this and not Samwell's page around it (see `PlansSheetHost`). The
 * very sheet Settings opens (`ModelPickerSheet`), so a choice made in either
 * place is the same choice. In the cloud there is nothing to pick: he chooses
 * a brain for each message himself.
 */
export function BrainSheetHost({ ref }: BrainSheetHostProps) {
  const tokens = useThemeTokens();
  const { device, onDelete } = useBrainSheetHost(ref);
  return (
    <ModelPickerSheet sheet={device} mutedForeground={tokens['--color-muted-foreground']} primary={tokens['--color-primary']} onDelete={onDelete} />
  );
}
