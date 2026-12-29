import { Image } from 'expo-image';
import React from 'react';
import { View } from 'react-native';
import { useCSSVariable } from 'uniwind';

import { X } from '@/components/icons';
import { Spinner } from '@/components/ui/spinner';
import { Touchable } from '@/components/ui/touchable';
import type { ChatImage } from '@/utils/chat-image';
import { asColor } from '@/utils/colors';

/** Four of these and their gaps fit across the narrowest phone, so the row never scrolls. */
const THUMB = { width: 56, height: 56 } as const;

type PhotoChipsProps = {
  photos: readonly ChatImage[];
  /** Picked and being readied: a box with a spinner holds their place. */
  adding: boolean;
  onRemove: (id: string) => void;
};

/** The photos waiting to go with the next message, each with its way off it. */
export function PhotoChips({ photos, adding, onRemove }: PhotoChipsProps) {
  const gold = asColor(useCSSVariable('--color-primary'));
  if (photos.length === 0 && !adding) return null;

  return (
    <View className="flex-row gap-3 px-2 pt-2">
      {photos.map((photo, index) => (
        <View key={photo.id}>
          <Image source={{ uri: photo.uri }} style={THUMB} contentFit="cover" />
          <Touchable
            className="absolute -right-2 -top-2 h-6 w-6 items-center justify-center border border-border bg-card"
            hitSlop={10}
            haptic="select"
            accessibilityRole="button"
            accessibilityLabel={`Remove photo ${index + 1}`}
            onPress={() => onRemove(photo.id)}
          >
            <X size={14} color={gold} strokeWidth={2.5} />
          </Touchable>
        </View>
      ))}
      {adding ? (
        <View className="items-center justify-center border border-border" style={THUMB} accessibilityLabel="Adding photos">
          <Spinner size="sm" />
        </View>
      ) : null}
    </View>
  );
}
