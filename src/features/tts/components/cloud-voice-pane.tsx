import React from 'react';
import { View } from 'react-native';

import { ChoiceChips } from '@/components/choice-chips';
import { InfoSheet } from '@/components/info-sheet';
import { CloudFigures } from '@/features/tts/components/cloud-figures';
import { CloudVoiceList } from '@/features/tts/components/cloud-voice-list';
import { SpeedChips } from '@/features/tts/components/speed-chips';
import type { BoxContent, VersionInfo } from '@/features/tts/utils/cloud-voice-cards';
import type { VoiceTier } from '@/features/tts/utils/voice-tiers';

export interface CloudVoicePaneProps {
  /** Every kind of voice, with how long a month lasts on it. */
  tiers: VoiceTier[];
  /** The chosen kind: its version, voice and the versions to choose between. Null with no plan. */
  content: BoxContent | null;
  /** What the "i" of each version opens, by model id. */
  info: Record<string, VersionInfo>;
  onMaker: (maker: string) => void;
  onModel: (modelId: string) => void;
  onVoice: (voice: string) => void;
}

/**
 * The cloud voices, laid out as a voice picker usually is: the kinds across
 * the top, then how they read (quality or speed), and the voices to tap and
 * hear last.
 *
 * Every voice is on every plan, so how long a month lasts is on each chip,
 * before it is chosen. What else a version costs is behind its "i".
 */
export function CloudVoicePane({ tiers, content, info, onMaker, onModel, onVoice }: CloudVoicePaneProps) {
  // Which version's sheet, kept while it slides away so its words do not vanish.
  const [sheet, setSheet] = React.useState<{ id: string; open: boolean } | null>(null);
  const openInfo = React.useCallback((id: string) => setSheet({ id, open: true }), []);
  const closeInfo = React.useCallback(() => setSheet((shown) => (shown ? { ...shown, open: false } : shown)), []);
  if (!content) return null;

  const { maker, model, voice, versions } = content;
  const shown = sheet ? (info[sheet.id] ?? null) : null;

  return (
    <View className="gap-4">
      <ChoiceChips choices={tiers} value={maker} onChange={onMaker} gutter="none" fill />
      {versions.length > 0 ? (
        <ChoiceChips label="QUALITY" choices={versions} value={model.id} onChange={onModel} onInfo={openInfo} gutter="none" fill />
      ) : null}
      {model.speedSupported ? <SpeedChips /> : null}
      {/* Last, because it is the long part and ends with the way to the rest.
          Keyed on the version, so a sample from the last one cannot play on. */}
      <CloudVoiceList key={model.id} modelId={model.id} voices={model.voices} selected={voice} onPick={onVoice} />
      {/* `nested`: in the reader this opens from inside the voice sheet. */}
      <InfoSheet visible={sheet?.open ?? false} onClose={closeInfo} info={shown} nested>
        {shown ? <CloudFigures figures={shown.figures} /> : null}
      </InfoSheet>
    </View>
  );
}
