import React from 'react';

import { TextSwitch } from '@/components/text-switch';
import type { VoiceSource } from '@/features/tts/utils/voice-copy';

export interface VoiceSourceSwitchProps {
  source: VoiceSource;
  /** Cloud voices are not open yet: drawn with a padlock. */
  cloudLocked: boolean;
  onSelectDevice: () => void;
  onSelectCloud: () => void;
  /** Opens what there is to know about cloud voices. */
  onCloudInfo: () => void;
}

/**
 * The first choice about a reading voice: where it runs. The same switch,
 * with the same two names, as Samwell's own, so the app has one idea of what
 * "on-device" and "cloud" mean.
 */
export function VoiceSourceSwitch({ source, cloudLocked, onSelectDevice, onSelectCloud, onCloudInfo }: VoiceSourceSwitchProps) {
  return (
    <TextSwitch<VoiceSource>
      options={[
        { value: 'device', label: 'ON-DEVICE' },
        { value: 'cloud', label: 'CLOUD', locked: cloudLocked, onInfo: cloudLocked ? undefined : onCloudInfo },
      ]}
      value={source}
      onChange={(next) => {
        if (next === 'device') onSelectDevice();
        else if (!cloudLocked) onSelectCloud();
      }}
    />
  );
}
