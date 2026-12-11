import React from 'react';
import { View } from 'react-native';

import { ChevronRight } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Touchable } from '@/components/ui/touchable';
import { VoiceListItem } from '@/features/tts/components/voice-list-item';
import { VoiceListSheet } from '@/features/tts/components/voice-list-sheet';
import { useCloudSamplePreview } from '@/features/tts/hooks/use-cloud-sample-preview';
import { useVoiceListPicker } from '@/features/tts/hooks/use-voice-list-picker';
import { cloudVoiceRows } from '@/features/tts/utils/cloud-voice-names';
import { voicesOnPage } from '@/features/tts/utils/voice-tiers';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import type { DeviceVoice } from '@/utils/device-voices';

export interface CloudVoiceListProps {
  modelId: string;
  /** The voices this model offers a reader. */
  voices: readonly string[];
  selected: string;
  onPick: (voice: string) => void;
}

/**
 * A cloud tier's voices on the page: a few to tap and hear, and the way to
 * the rest. The whole list opens in the sheet every voice picker uses, which
 * is built for a long one; fifty rows on the page itself would not be.
 */
export function CloudVoiceList({ modelId, voices, selected, onPick }: CloudVoiceListProps) {
  const tokens = useThemeTokens();
  const gold = tokens['--color-primary'];
  const muted = tokens['--color-muted-foreground'];
  const { previewingVoice, preparingVoice, previewError, preview, stop } = useCloudSamplePreview(modelId);
  const rows = React.useMemo(() => cloudVoiceRows(voices), [voices]);
  const start = React.useCallback((voice: DeviceVoice) => preview(voice.identifier), [preview]);
  const pick = React.useCallback((voice: DeviceVoice) => onPick(voice.identifier), [onPick]);
  const picker = useVoiceListPicker({ previewing: previewingVoice, start, stop, onPick: pick });
  const onPage = React.useMemo(() => cloudVoiceRows(voicesOnPage(voices, selected)), [voices, selected]);

  return (
    <View>
      <View accessibilityRole="radiogroup">
        {onPage.map((row) =>
          row.kind === 'voice' ? (
            <VoiceListItem
              key={row.key}
              voice={row.voice}
              isSelected={row.voice.identifier === selected}
              isPreviewing={previewingVoice === row.voice.identifier}
              isPreparing={preparingVoice === row.voice.identifier}
              primary={gold}
              mutedForeground={muted}
              gutter={false}
              onSelect={pick}
              onPreview={picker.sheet.onPreview}
            />
          ) : null,
        )}
      </View>
      {voices.length > onPage.length ? (
        <Touchable
          className="min-h-12 flex-row items-center justify-between"
          onPress={picker.show}
          haptic="select"
          accessibilityRole="button"
          accessibilityLabel={`All ${voices.length} voices`}
        >
          <ThemedText type="labelSm" color={gold}>
            {`ALL ${voices.length} VOICES`}
          </ThemedText>
          <ChevronRight size={16} color={gold} />
        </Touchable>
      ) : null}
      <VoiceListSheet
        {...picker.sheet}
        title="Select voice"
        rows={rows}
        loading={false}
        selected={selected}
        previewing={previewingVoice}
        preparing={preparingVoice}
        note={previewError}
      />
      {previewError && !picker.open ? (
        <ThemedText type="bodySm" color={muted}>
          {previewError}
        </ThemedText>
      ) : null}
    </View>
  );
}
