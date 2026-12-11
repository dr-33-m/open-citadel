import React from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { NativeVoicePicker } from '@/features/tts/components/native-voice-picker';
import { SpeedChips } from '@/features/tts/components/speed-chips';
import { useThemeTokens } from '@/hooks/use-theme-tokens';

export interface LiteVoicePaneProps {
  /** The saved phone voice's identifier, '' for the system default. */
  selected: string;
  onSelect: (identifier: string, language: string) => void;
  /** Something to say above the voices, e.g. that their speed cannot be changed here. */
  note: string | null;
  showSpeed: boolean;
}

/** Everything that belongs to the Lite voices: their speed, then the voices. */
export function LiteVoicePane({ selected, onSelect, note, showSpeed }: LiteVoicePaneProps) {
  const muted = useThemeTokens()['--color-muted-foreground'];
  return (
    <View className="gap-4">
      {showSpeed ? <SpeedChips /> : null}
      {note ? (
        <ThemedText type="bodySm" color={muted}>
          {note}
        </ThemedText>
      ) : null}
      <NativeVoicePicker selected={selected} onSelect={onSelect} />
    </View>
  );
}
