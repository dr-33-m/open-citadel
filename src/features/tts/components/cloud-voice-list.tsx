import React from 'react';

import { VoiceList } from '@/features/tts/components/voice-list';
import { useCloudSamplePreview } from '@/features/tts/hooks/use-cloud-sample-preview';
import { useVoicePreviewToggle } from '@/features/tts/hooks/use-voice-preview-toggle';
import { cloudVoiceRows } from '@/features/tts/utils/cloud-voice-names';
import type { DeviceVoice } from '@/utils/device-voices';

export interface CloudVoiceListProps {
  modelId: string;
  /** The voices this model offers a reader. */
  voices: readonly string[];
  selected: string;
  onPick: (voice: string) => void;
}

/** A cloud kind's voices in the one voice list, each with its free sample. */
export function CloudVoiceList({ modelId, voices, selected, onPick }: CloudVoiceListProps) {
  const { previewingVoice, preparingVoice, previewError, preview, stop } = useCloudSamplePreview(modelId);
  const rows = React.useMemo(() => cloudVoiceRows(voices), [voices]);
  const start = React.useCallback((voice: DeviceVoice) => preview(voice.identifier), [preview]);
  const pick = React.useCallback((voice: DeviceVoice) => onPick(voice.identifier), [onPick]);
  const onPreview = useVoicePreviewToggle({ previewing: previewingVoice, start, stop });

  return (
    <VoiceList
      rows={rows}
      selected={selected}
      previewing={previewingVoice}
      preparing={preparingVoice}
      note={previewError}
      onSelect={pick}
      onPreview={onPreview}
    />
  );
}
