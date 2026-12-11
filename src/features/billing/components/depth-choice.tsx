import React from 'react';
import { View } from 'react-native';

import { ChoiceChips } from '@/components/choice-chips';
import { ThemedText } from '@/components/themed-text';
import { DEPTH_ABOUT, DEPTH_CHOICES, DEPTH_LABEL } from '@/features/billing/utils/depth-copy';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import type { Depth } from 'samwell-shared';

export interface DepthChoiceProps {
  value: Depth;
  onChange: (depth: Depth) => void;
}

/**
 * How hard he thinks: Everyday or Deep, with what each is for under it. The
 * same chips as the reading voice's kinds, so choosing between a cheaper and
 * a dearer thing looks the same wherever it is.
 */
export function DepthChoice({ value, onChange }: DepthChoiceProps) {
  const muted = useThemeTokens()['--color-muted-foreground'];

  return (
    <View className="gap-2">
      <ThemedText type="labelSm" color={muted}>
        {DEPTH_LABEL}
      </ThemedText>
      <ChoiceChips choices={DEPTH_CHOICES} value={value} onChange={onChange} gutter="none" fill />
      <ThemedText type="bodySm" color={muted}>
        {DEPTH_ABOUT[value]}
      </ThemedText>
    </View>
  );
}
