import { useEffect, useMemo } from 'react';
import type { VoiceModelView } from 'samwell-shared';

import { useOnScreen } from '@/components/kept-alive';
import { showToast } from '@/components/toast/toast-provider';
import { showcaseVoices } from '@/features/billing/utils/plan-pitch';
import { useCloudSamplePreview } from '@/features/tts/hooks/use-cloud-sample-preview';
import { cloudVoiceLabel } from '@/features/tts/utils/cloud-voice-names';

/** The paywall's three voices, and which of them is being heard. */
export function useShowcaseVoices(voices: readonly VoiceModelView[]) {
  const { previewingVoice, preparingVoice, previewError, preview, stop } = useCloudSamplePreview(null);
  const rows = useMemo(() => showcaseVoices(voices), [voices]);

  // A pane put away rather than removed must not go on talking.
  const onScreen = useOnScreen();
  useEffect(() => {
    if (!onScreen) stop();
  }, [onScreen, stop]);

  useEffect(() => {
    if (previewError) showToast({ message: previewError, key: 'voice-sample' });
  }, [previewError]);

  return rows.map((row) => ({
    ...row,
    name: cloudVoiceLabel(row.voice),
    playing: previewingVoice === row.voice,
    preparing: preparingVoice === row.voice,
    onPress: () => (previewingVoice === row.voice ? stop() : void preview(row.voice, row.modelId)),
  }));
}
