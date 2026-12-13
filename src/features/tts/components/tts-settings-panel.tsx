import React from 'react';
import { View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { InfoSheet } from '@/components/info-sheet';
import { ThemedText } from '@/components/themed-text';
import { EnhancedVoicePane } from '@/features/tts/components/enhanced-voice-pane';
import { LiteVoicePane } from '@/features/tts/components/lite-voice-pane';
import { SwitchPanes } from '@/components/switch-panes';
import { useAiVoiceEngine } from '@/features/tts/hooks/use-ai-voice-engine';
import { useEnhancedFit } from '@/features/tts/hooks/use-enhanced-fit';
import { useVoiceKind } from '@/features/tts/hooks/use-voice-kind';
import { OnDeviceVoiceSwitch } from '@/features/tts/components/on-device-voice-switch';
import { VoiceListSurface } from '@/features/tts/components/voice-list';
import { VoiceSourceSwitch } from '@/features/tts/components/voice-source-switch';
import { EnhancedFitMark } from '@/features/tts/components/enhanced-fit-mark';
import { EnhancedFitSheet } from '@/features/tts/components/enhanced-fit-sheet';
import { CloudSourcePane } from '@/features/tts/components/cloud-source-pane';
import { useCloudVoicePane } from '@/features/tts/hooks/use-cloud-voice-pane';
import { useVoiceSource } from '@/features/tts/hooks/use-voice-source';
import { CLOUD_INFO, ENHANCED_UNSUPPORTED, LITE_SPEED_FIXED, ON_DEVICE_KINDS, type VoiceSource } from '@/features/tts/utils/voice-copy';
import { Touchable } from '@/components/ui/touchable';
import {
  AI_VOICES_SUPPORTED,
  NATIVE_SPEED_SUPPORTED,
  NATIVE_VOICE_AVAILABLE,
  type OnDeviceMode,
} from '@/services/device-tts/catalogue';
import { prefetchDeviceVoices } from '@/query-manager/device-voices';
import { asColor } from '@/utils/colors';

/** The kinds, left to right as the switch draws them. */
const KIND_ORDER = ON_DEVICE_KINDS.map((kind) => kind.mode);

/** The sources, left to right as the switch draws them. */
const SOURCE_ORDER: readonly VoiceSource[] = ['device', 'cloud'];

export interface TtsSettingsPanelProps {
  /** Closes the sheet this panel is mounted in, shown as a "DONE" control
   * beside the panel's heading. Omitted in Settings, which has its own
   * header and its own way back. */
  onDone?: () => void;
  /**
   * Build the controls that are not showing while they are hidden, so
   * choosing them only reveals them (`KeptAlive`). For Settings, whose pane
   * is itself built after the screen has landed; a sheet leaves it off, since
   * it would build them mid-rise.
   */
  warm?: boolean;
  /**
   * Only the cloud's voices, with no source switch: opened from a book
   * being heard, which only a cloud voice can read. Choosing one is still
   * the reader's cloud voice; the phone's voices stay as they were.
   */
  cloudOnly?: boolean;
}

/**
 * The reading voice's settings. The first choice is where the voice runs:
 * on-device, or in the cloud. Cloud without a plan can still be chosen, and
 * shows the plans where its voices would be (`useVoiceSource`,
 * `CloudVoicePlans`); with one, its pane offers the kind of voice, the voice,
 * its quality and speed (`CloudVoicePane`). The "i" on Cloud says where the
 * page goes and what is paid for. The two sources' controls trade places
 * under the switch, as the kinds do under theirs.
 * On-device then has two kinds, on one switch, and each shows its own controls:
 *
 * - Enhanced (`ai`): which voice box reads (Paradee, Supertonic or Kokoro),
 *   its speed, then its download card until its voices are on the device, and
 *   its voices after. Before that there is nothing to preview or pick.
 * - Lite (`native`): reading speed (Android only), then the phone's voices.
 *   Nothing to download.
 *
 * The switch only shows where there is a choice to make: a phone that cannot
 * run the Enhanced voices at all says so in a line and shows the Lite ones,
 * and where there is no Lite path at all (web) only the Enhanced controls
 * show. Each voice box says how this phone will cope with it in a mark under
 * its line, which opens `EnhancedFitSheet`: where the box will be slow that is
 * a warning, never a lock.
 *
 * Everything that belongs to a kind is in its pane, and the two panes trade
 * places under the switch (`SwitchPanes`). Panes drawn once are kept, so
 * going back to one is a reveal.
 *
 * Otherwise self-contained: it and the components it hosts read and write
 * `useSettingsStore`/`useTtsStore` directly, so the Settings page and the
 * reader's own long-press quick-settings sheet can both mount it and always
 * show the same state.
 */
export function TtsSettingsPanel({ onDone, warm = false, cloudOnly = false }: TtsSettingsPanelProps) {
  const [mutedForeground, primary] = useCSSVariable(['--color-muted-foreground', '--color-primary']);

  const { source, mode, liteVoiceId, selectKind, selectDevice: backToDevice, selectPhoneVoice } = useVoiceKind();
  const ai = useAiVoiceEngine();
  const voiceSource = useVoiceSource({ source, selectDevice: backToDevice });
  const cloud = useCloudVoicePane({ cloudOnly });

  React.useEffect(() => {
    // The phone's first answer is the slow one, so it is asked for now,
    // whichever kind of voice is chosen, not when the list is opened.
    if (NATIVE_VOICE_AVAILABLE && !cloudOnly) prefetchDeviceVoices();
  }, [cloudOnly]);

  const nativeNote = NATIVE_SPEED_SUPPORTED ? null : LITE_SPEED_FIXED;
  const canSwitchKind = NATIVE_VOICE_AVAILABLE && AI_VOICES_SUPPORTED;
  const fit = useEnhancedFit(ai.section.engine);
  const [cloudInfoVisible, setCloudInfoVisible] = React.useState(false);
  const openCloudInfo = React.useCallback(() => setCloudInfoVisible(true), []);
  const closeCloudInfo = React.useCallback(() => setCloudInfoVisible(false), []);

  const switchToLite = () => {
    fit.close();
    selectKind('native');
  };
  const switchToCloud = () => {
    fit.close();
    voiceSource.selectCloud();
  };

  const panes: Record<OnDeviceMode, React.ReactNode> = {
    native: (
      <LiteVoicePane
        selected={liteVoiceId}
        onSelect={selectPhoneVoice}
        note={nativeNote}
        showSpeed={NATIVE_SPEED_SUPPORTED}
      />
    ),
    ai: (
      <EnhancedVoicePane
        mark={<EnhancedFitMark {...fit.mark} />}
        section={ai.section}
        showSpeed={ai.downloaded}
        rates={ai.rates}
      />
    ),
  };

  return (
    // `onDone` is only given in the reader's sheet, whose ground is not the page's.
    <VoiceListSurface.Provider value={onDone ? 'popover' : 'background'}>
    {/* Takes the page's height, so the paywall under Cloud can sit at the bottom. */}
    <View className="grow gap-4">
      {onDone ? (
        <View className="flex-row items-baseline justify-between">
          <ThemedText type="labelSm" color={asColor(mutedForeground)}>
            {cloudOnly ? 'LISTENING VOICE' : 'READING VOICE'}
          </ThemedText>
          <Touchable onPress={onDone} haptic="tap" hitSlop={8}>
            <ThemedText type="labelSm" color={asColor(primary)}>
              DONE
            </ThemedText>
          </Touchable>
        </View>
      ) : null}

      {cloudOnly ? null : (
        <VoiceSourceSwitch
          source={voiceSource.shown}
          cloudLocked={voiceSource.cloudLocked}
          onSelectDevice={voiceSource.selectDevice}
          onSelectCloud={voiceSource.selectCloud}
          onCloudInfo={openCloudInfo}
        />
      )}

      {voiceSource.note ? (
        <ThemedText type="bodySm" color={asColor(mutedForeground)}>
          {voiceSource.note}
        </ThemedText>
      ) : null}

      <SwitchPanes
        order={SOURCE_ORDER}
        value={cloudOnly ? 'cloud' : voiceSource.shown}
        warm={warm}
        panes={{
          device: cloudOnly ? null : (
            <View className="gap-4">
              {NATIVE_VOICE_AVAILABLE && !AI_VOICES_SUPPORTED ? (
                <ThemedText type="bodySm" color={asColor(mutedForeground)}>
                  {ENHANCED_UNSUPPORTED}
                </ThemedText>
              ) : null}
              <View className="gap-4">
                {canSwitchKind ? <OnDeviceVoiceSwitch mode={mode} onChange={selectKind} /> : null}
                <SwitchPanes order={KIND_ORDER} value={mode} warm={warm} panes={panes} />
              </View>
            </View>
          ),
          cloud: (
            <CloudSourcePane
              view={voiceSource.pane}
              warm={warm}
              voices={{
                tiers: cloud.tiers,
                content: cloud.content,
                info: cloud.info,
                onMaker: cloud.chooseMaker,
                onModel: cloud.chooseModel,
                onVoice: cloud.chooseVoice,
              }}
              onRetry={voiceSource.retry}
            />
          ),
        }}
      />

      <EnhancedFitSheet
        {...fit.sheet}
        onUseLite={switchToLite}
        onUseCloud={voiceSource.cloudLocked ? undefined : switchToCloud}
      />
      {/* Over the panel wherever it is mounted: in the reader that is inside
          the voice sheet, so it must push rather than replace it. */}
      <InfoSheet visible={cloudInfoVisible} onClose={closeCloudInfo} info={CLOUD_INFO} nested />
    </View>
    </VoiceListSurface.Provider>
  );
}
