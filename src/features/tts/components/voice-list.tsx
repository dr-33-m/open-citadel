import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list';
import React from 'react';
import { View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';

import { ChevronDown, ChevronUp } from '@/components/icons';
import { PageFade, type FadeSurface } from '@/components/scroll-fades';
import { VoiceListSkeleton } from '@/components/skeletons/voice-list-skeleton';
import { ThemedText } from '@/components/themed-text';
import { Touchable } from '@/components/ui/touchable';
import { VoiceListItem } from '@/features/tts/components/voice-list-item';
import { useVoiceListOpen } from '@/features/tts/hooks/use-voice-list-open';
import { closedRows, voiceCount } from '@/features/tts/utils/voice-rows';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import type { DeviceVoice, DeviceVoiceRow } from '@/utils/device-voices';

/** The ground the list sits on, so its fade blends: a page, or the reader's voice sheet. */
export const VoiceListSurface = React.createContext<FadeSurface>('background');

export interface VoiceListProps {
  rows: DeviceVoiceRow[];
  /** The saved voice's identifier, '' for the system default. */
  selected: string;
  previewing: string | null;
  /** The voice whose sample is being made and cannot be heard yet. */
  preparing?: string | null;
  /** The phone has not said which voices it has yet. */
  loading?: boolean;
  /** Something a sample has to say for itself: it is still loading, or it failed. */
  note?: string | null;
  onSelect: (voice: DeviceVoice) => void;
  onPreview: (voice: DeviceVoice) => void;
}

/**
 * Choosing a voice, for every kind of voice: a few to tap and hear, and ALL
 * VOICES, which opens the rest right there, down to the bottom of the screen,
 * in a box that scrolls. The same row closes it again.
 *
 * The one list. The phone's own voices, the Enhanced ones and each cloud
 * kind's differ only in what they hand it. A fourth kind of voice is a fourth
 * piece of wiring, never a second list.
 */
export function VoiceList({
  rows,
  selected,
  previewing,
  preparing = null,
  loading = false,
  note,
  onSelect,
  onPreview,
}: VoiceListProps) {
  const tokens = useThemeTokens();
  const gold = tokens['--color-primary'];
  const muted = tokens['--color-muted-foreground'];
  const surface = React.useContext(VoiceListSurface);
  const { ref, opened, toggle } = useVoiceListOpen(rows, selected);
  const open = opened !== null;
  const closed = React.useMemo(() => closedRows(rows, selected), [rows, selected]);
  const total = voiceCount(rows);

  const draw = (row: DeviceVoiceRow) =>
    row.kind === 'header' ? (
      <View className="py-2">
        <ThemedText type="labelSm" color={muted}>
          {row.title}
        </ThemedText>
      </View>
    ) : (
      <VoiceListItem
        voice={row.voice}
        isSelected={row.voice.identifier === selected}
        isPreviewing={previewing === row.voice.identifier}
        isPreparing={preparing === row.voice.identifier}
        primary={gold}
        mutedForeground={muted}
        gutter={false}
        onSelect={onSelect}
        onPreview={onPreview}
      />
    );

  if (loading) return <VoiceListSkeleton />;
  const hasMore = total > closed.length;

  return (
    <View ref={ref} collapsable={false}>
      {opened ? (
        <View style={{ height: opened.height }} accessibilityRole="radiogroup">
          <PageFade edges="both" surface={surface}>
            <FlashList
              data={rows}
              keyExtractor={(row) => row.key}
              getItemType={(row) => row.kind}
              renderItem={({ item }: ListRenderItemInfo<DeviceVoiceRow>) => draw(item)}
              extraData={`${selected}|${previewing}|${preparing}`}
              initialScrollIndex={opened.startAt}
              // A list inside the page's own scroll: it takes the drag that starts on it.
              nestedScrollEnabled
              renderScrollComponent={ScrollView}
              showsVerticalScrollIndicator={false}
            />
          </PageFade>
        </View>
      ) : (
        <View accessibilityRole="radiogroup">
          {closed.map((row) => (
            <React.Fragment key={row.key}>{draw(row)}</React.Fragment>
          ))}
        </View>
      )}
      {hasMore ? (
        <Touchable
          className="min-h-12 flex-row items-center justify-between"
          onPress={toggle}
          haptic="select"
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={open ? 'Show fewer voices' : `All ${total} voices`}
        >
          <ThemedText type="labelSm" color={gold}>
            {open ? 'SHOW FEWER' : `ALL ${total} VOICES`}
          </ThemedText>
          {open ? <ChevronUp size={16} color={gold} /> : <ChevronDown size={16} color={gold} />}
        </Touchable>
      ) : null}
      {note ? (
        <ThemedText type="bodySm" color={muted}>
          {note}
        </ThemedText>
      ) : null}
    </View>
  );
}
