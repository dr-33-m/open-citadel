import React from 'react';
import { View } from 'react-native';
import type { Depth } from 'samwell-shared';

import { ThemedText } from '@/components/themed-text';
import { Sheet } from '@/components/ui/sheet';
import { DepthChoice } from '@/features/billing/components/depth-choice';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

type EffortSheetProps = {
  visible: boolean;
  value: Depth;
  onChange: (depth: Depth) => void;
  onClose: () => void;
};

/**
 * How hard he thinks, changed from inside the chat: the same two chips as
 * Settings, so a harder question can be given more effort without leaving it.
 * Takes effect from the next message.
 */
export function EffortSheet({ visible, value, onChange, onClose }: EffortSheetProps) {
  const tokens = useThemeTokens();

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View className="gap-4 px-6 pb-6">
        <ThemedText type="bodySm" color={tokens['--color-muted-foreground']}>
          Takes effect from your next message.
        </ThemedText>
        <DepthChoice value={value} onChange={onChange} nested />
      </View>
    </Sheet>
  );
}
