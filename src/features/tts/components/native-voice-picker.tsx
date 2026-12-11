import React from 'react';

import { VoiceList } from '@/features/tts/components/voice-list';
import { useDeviceVoices } from '@/features/tts/hooks/use-device-voices';
import { useVoicePreviewToggle } from '@/features/tts/hooks/use-voice-preview-toggle';
import type { DeviceVoice } from '@/utils/device-voices';

export interface NativeVoicePickerProps {
  /** The saved phone voice's identifier, '' for the system default. */
  selected: string;
  /** `identifier` and `language` are '' for the system default. */
  onSelect: (identifier: string, language: string) => void;
}

/** The Lite voice: the phone's own English voices in the one voice list, each with a preview the phone speaks itself. */
export function NativeVoicePicker({ selected, onSelect }: NativeVoicePickerProps) {
  const { rows, loading, previewing, preview, stop } = useDeviceVoices();
  const pick = React.useCallback((voice: DeviceVoice) => onSelect(voice.identifier, voice.language), [onSelect]);
  const onPreview = useVoicePreviewToggle({ previewing, start: preview, stop });

  return (
    <VoiceList
      rows={rows}
      loading={loading}
      selected={selected}
      previewing={previewing}
      onSelect={pick}
      onPreview={onPreview}
    />
  );
}
