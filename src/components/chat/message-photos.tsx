import { Image } from 'expo-image';
import React from 'react';
import { View } from 'react-native';

import { Touchable } from '@/components/ui/touchable';
import { photoSize } from '@/features/chat/utils/photos';
import type { ChatImage } from '@/utils/chat-image';

type MessagePhotosProps = {
  photos: readonly ChatImage[];
  onOpen?: (photo: ChatImage) => void;
  /** The long press the message's words answer, so a photo alone answers it too. */
  onLongPress?: () => void;
  ref?: React.Ref<View>;
};

/** The photos of one of the reader's messages, above its words. */
export function MessagePhotos({ photos, onOpen, onLongPress, ref }: MessagePhotosProps) {
  return (
    <View ref={ref} className="max-w-[220px] flex-row flex-wrap justify-end gap-1 self-end">
      {photos.map((photo, index) => (
        <Touchable
          key={photo.id}
          className="bg-muted"
          onPress={onOpen ? () => onOpen(photo) : undefined}
          onLongPress={onLongPress}
          accessibilityRole="imagebutton"
          accessibilityLabel={photos.length > 1 ? `Photo ${index + 1} of ${photos.length}` : 'Photo'}
          accessibilityHint="Opens the photo"
        >
          <Image source={{ uri: photo.uri }} style={photoSize(photos.length, photo)} contentFit="cover" />
        </Touchable>
      ))}
    </View>
  );
}
