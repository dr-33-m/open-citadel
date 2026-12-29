import React from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Check, ScrollText } from '@/components/icons';
import { OnboardingStage } from '@/components/stage/onboarding-stage';
import { StageGlyph } from '@/components/stage/stage-glyph';
import { StageHeading } from '@/components/stage/stage-heading';
import { ThemedText } from '@/components/themed-text';
import { GoldButton } from '@/components/ui/gold-button';
import { layout, revealIn } from '@/constants/theme';
import { MEMORY_PITCH } from '@/features/samwell-memory/utils/memory-pitch';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

/**
 * The Biography page for somebody without Samwell Cloud: what the plan would
 * keep for them, and the one button that gets it, pinned where the thumb is.
 */
export function MemoryPitch({ onGet }: { onGet: () => void }) {
  const tokens = useThemeTokens();
  const insets = useSafeAreaInsets();

  return (
    <OnboardingStage
      bottomPadding={insets.bottom + layout.gutter}
      footer={<GoldButton label={MEMORY_PITCH.action} onPress={onGet} />}
    >
      <StageGlyph icon={ScrollText} color={tokens['--color-primary']} />
      <StageHeading title={MEMORY_PITCH.title} subtitle={MEMORY_PITCH.line} />
      <Animated.View entering={revealIn(2)} className="gap-4 self-stretch">
        {MEMORY_PITCH.points.map((point) => (
          <View key={point} className="flex-row gap-3">
            <View className="pt-0.5">
              <Check size={16} color={tokens['--color-primary']} />
            </View>
            <ThemedText type="bodySm" className="flex-1">
              {point}
            </ThemedText>
          </View>
        ))}
      </Animated.View>
    </OnboardingStage>
  );
}
