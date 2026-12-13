import React from 'react';

import { VoiceList } from '@/features/tts/components/voice-list';
import { useVoicePreview } from '@/features/tts/hooks/use-voice-preview';
import { useVoicePreviewToggle } from '@/features/tts/hooks/use-voice-preview-toggle';
import { enhancedVoiceRows } from '@/features/tts/utils/enhanced-voices';
import { voiceDescriptor, voiceLabel, type AiVoice } from '@/services/device-tts/catalogue';
import type { DeviceVoice } from '@/utils/device-voices';

export interface EnhancedVoicePickerProps {
  /** The chosen voice box's voices. */
  voices: readonly AiVoice[];
  /** The voice in use, which is one of them. */
  selected: AiVoice;
  onPick: (voice: AiVoice) => void;
}

const NAMING = { label: voiceLabel, descriptor: voiceDescriptor };

/** The Enhanced voice: the chosen voice box's voices in the one voice list, each with a sample made on the phone. */
export function EnhancedVoicePicker({ voices, selected, onPick }: EnhancedVoicePickerProps) {
  const { previewingVoice, preparingVoice, previewError, previewNotice, preview, stop } = useVoicePreview();
  const rows = React.useMemo(() => enhancedVoiceRows(voices, NAMING), [voices]);
  const start = React.useCallback((voice: DeviceVoice) => preview(voice.identifier as AiVoice), [preview]);
  const pick = React.useCallback((voice: DeviceVoice) => onPick(voice.identifier as AiVoice), [onPick]);
  const onPreview = useVoicePreviewToggle({ previewing: previewingVoice, start, stop });

  return (
    <VoiceList
      rows={rows}
      selected={selected}
      previewing={previewingVoice}
      preparing={preparingVoice}
      note={previewError || previewNotice}
      onSelect={pick}
      onPreview={onPreview}
    />
  );
}
