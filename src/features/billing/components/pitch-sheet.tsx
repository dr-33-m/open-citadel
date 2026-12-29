import React from 'react';
import { View } from 'react-native';
import type { VoiceModelView } from 'samwell-shared';

import { FitSheet } from '@/components/fit-sheet';
import { ThemedText } from '@/components/themed-text';
import { GoldButton } from '@/components/ui/gold-button';
import { spacing } from '@/constants/theme';
import { PitchBody } from '@/features/billing/components/pitch-body';
import type { PlanCommitProps } from '@/features/billing/components/plan-commit';
import { PITCH_COPY, type Pitch } from '@/features/billing/utils/plan-pitch';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

const CONTENT = { paddingHorizontal: spacing[6], paddingVertical: spacing[4] };

export interface PitchSheetProps {
  visible: boolean;
  onClose: () => void;
  /** The half of the plan the screen behind is not showing. */
  pitch: Pitch;
  voices: readonly VoiceModelView[];
  action: PlanCommitProps['action'];
}

/** The rest of what the price buys, behind "all included". */
export function PitchSheet({ visible, onClose, pitch, voices, action }: PitchSheetProps) {
  const muted = useThemeTokens()['--color-muted-foreground'];
  const copy = PITCH_COPY[pitch];

  return (
    <FitSheet
      visible={visible}
      onClose={onClose}
      // The paywall may itself be a sheet: this rises over it, not instead.
      stackBehavior="push"
      heightRatio={0.9}
      header={
        <View className="gap-1 px-6 pb-2">
          <ThemedText type="headlineLg">{copy.sheetTitle}</ThemedText>
          <ThemedText type="bodySm" color={muted}>
            {copy.line}
          </ThemedText>
        </View>
      }
      contentStyle={CONTENT}
      footer={
        action ? (
          <View className="px-6 pb-4 pt-2">
            <GoldButton {...action} icon={undefined} size="compact" />
          </View>
        ) : undefined
      }
    >
      <PitchBody pitch={pitch} voices={voices} />
    </FitSheet>
  );
}
