import React from 'react';
import { View } from 'react-native';
import type { VoiceModelView } from 'samwell-shared';

import { Pause, Play } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Spinner } from '@/components/ui/spinner';
import { Touchable } from '@/components/ui/touchable';
import { useShowcaseVoices } from '@/features/billing/hooks/use-showcase-voices';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

/**
 * Three voices to hear before paying: the sound does the selling. The samples
 * are free files, so listening moves nobody's balance.
 */
export function PitchVoices({ voices }: { voices: readonly VoiceModelView[] }) {
  const tokens = useThemeTokens();
  const gold = tokens['--color-primary'];
  const muted = tokens['--color-muted-foreground'];
  const rows = useShowcaseVoices(voices);

  return (
    <View className="border-t border-border">
      {rows.map((row) => (
        <Touchable
          key={row.voice}
          className="min-h-20 flex-row items-center gap-4 border-b border-border"
          onPress={row.onPress}
          haptic="select"
          accessibilityRole="button"
          accessibilityLabel={`${row.playing ? 'Stop' : 'Hear'} ${row.name}, ${row.mood}`}
          accessibilityState={{ busy: row.preparing }}
        >
          <View className="h-12 w-12 items-center justify-center border border-primary bg-card">
            {row.preparing ? (
              <Spinner size="sm" />
            ) : row.playing ? (
              <Pause size={18} color={gold} />
            ) : (
              <Play size={18} color={gold} />
            )}
          </View>
          <View className="flex-1">
            <ThemedText type="headlineSm">{row.name}</ThemedText>
            <ThemedText type="bodySm" color={muted}>
              {row.mood}
            </ThemedText>
          </View>
        </Touchable>
      ))}
    </View>
  );
}
