import React from 'react';
import { Pressable, View } from 'react-native';

import { Check, Pause, Play } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { Spinner } from '@/components/ui/spinner';
import { Touchable } from '@/components/ui/touchable';
import { cn } from '@/lib/cn';
import type { DeviceVoice } from '@/utils/device-voices';

export interface VoiceListItemProps {
  voice: DeviceVoice;
  isSelected: boolean;
  isPreviewing: boolean;
  /** The sample was asked for and cannot be heard yet: the play mark gives way to a spinner. */
  isPreparing?: boolean;
  primary?: string;
  mutedForeground?: string;
  /** Off where the row sits on a page that already has its gutter. */
  gutter?: boolean;
  onSelect: (voice: DeviceVoice) => void;
  onPreview: (voice: DeviceVoice) => void;
}

const pressedDim = ({ pressed }: { pressed: boolean }) => (pressed ? { opacity: 0.6 } : null);

/**
 * One voice of any kind: its picture, which plays it, then its name, which
 * chooses it. The way voice lists work in the apps people already know.
 *
 * Memoized on primitives: a selection or preview flip re-renders the affected
 * rows, not every voice in the list.
 */
export const VoiceListItem = React.memo(function VoiceListItem({
  voice,
  isSelected,
  isPreviewing,
  isPreparing = false,
  primary,
  mutedForeground,
  gutter = true,
  onSelect,
  onPreview,
}: VoiceListItemProps) {
  const playable = Boolean(voice.identifier);

  return (
    <Touchable
      className={cn('flex-row items-center gap-4 border-b border-border py-3', gutter && 'px-6')}
      onPress={() => onSelect(voice)}
      // Choosing a voice is a selection, and is felt as one.
      haptic="select"
      accessibilityRole="radio"
      accessibilityState={{ selected: isSelected }}
    >
      {/* A plain `Pressable`, not a `Touchable`: there is one of these on
          every row of a long list, and a second animated press on each was
          a measurable part of what the list cost to mount. */}
      <Pressable
        onPress={(event) => {
          event.stopPropagation();
          if (playable) onPreview(voice);
          else onSelect(voice);
        }}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={isPreparing ? `Preparing ${voice.name}. Stop` : `Preview ${voice.name}`}
        accessibilityState={{ busy: isPreparing }}
        style={pressedDim}
      >
        <View className="h-11 w-11 items-center justify-center bg-muted">
          <ThemedText type="headlineSm">{voice.name.charAt(0)}</ThemedText>
          {playable ? (
            <View className="absolute -bottom-1 -right-1 h-5 w-5 items-center justify-center border border-primary bg-card">
              {isPreparing ? (
                <Spinner size="sm" />
              ) : isPreviewing ? (
                <Pause size={10} color={primary} />
              ) : (
                <Play size={10} color={primary} />
              )}
            </View>
          ) : null}
        </View>
      </Pressable>
      <View className="flex-1">
        <ThemedText type="headlineSm">{voice.name}</ThemedText>
        {voice.language ? (
          <ThemedText type="bodySm" color={mutedForeground}>
            {voice.language}
          </ThemedText>
        ) : null}
      </View>
      {voice.quality ? (
        <View className="bg-muted px-2 py-[2px]">
          <ThemedText type="labelSm" color={mutedForeground}>
            {voice.quality}
          </ThemedText>
        </View>
      ) : null}
      {isSelected ? <Check size={20} color={primary} strokeWidth={2.5} /> : null}
    </Touchable>
  );
});
