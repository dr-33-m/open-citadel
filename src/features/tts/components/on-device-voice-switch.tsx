import React from 'react';

import { ChoiceChips } from '@/components/choice-chips';
import { ON_DEVICE_KINDS } from '@/features/tts/utils/voice-copy';
import type { OnDeviceMode } from '@/services/device-tts/catalogue';

const KINDS = ON_DEVICE_KINDS.map((kind) => ({
  value: kind.mode,
  label: kind.name.toUpperCase(),
  detail: kind.detail,
}));

export interface OnDeviceVoiceSwitchProps {
  mode: OnDeviceMode;
  onChange: (mode: OnDeviceMode) => void;
}

/**
 * The two kinds of on-device voice, Lite (the phone's own) and Enhanced (the
 * ones Open Citadel downloads), drawn as the cloud's kinds are: a chip each,
 * with what it is under its name. Their controls trade places under it
 * (`SwitchPanes`).
 */
export function OnDeviceVoiceSwitch({ mode, onChange }: OnDeviceVoiceSwitchProps) {
  return <ChoiceChips choices={KINDS} value={mode} onChange={onChange} gutter="none" fill />;
}
