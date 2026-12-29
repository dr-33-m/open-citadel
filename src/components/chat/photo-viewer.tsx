import { Image } from 'expo-image';
import React from 'react';
import { Modal, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCSSVariable } from 'uniwind';

import { X } from '@/components/icons';
import { IconButton } from '@/components/icon-button';
import type { ChatImage } from '@/utils/chat-image';
import { asColor } from '@/utils/colors';

const FILL = { flex: 1 } as const;

type PhotoViewerProps = {
  visible: boolean;
  /** Kept while it closes, so it fades out still showing the photo. */
  photo: ChatImage | null;
  onClose: () => void;
};

/** One photo, whole, over everything. */
export function PhotoViewer({ visible, photo, onClose }: PhotoViewerProps) {
  const insets = useSafeAreaInsets();
  const gold = asColor(useCSSVariable('--color-primary'));

  return (
    <Modal visible={visible} onRequestClose={onClose} animationType="fade" statusBarTranslucent navigationBarTranslucent>
      <View className="flex-1 bg-background" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <View className="flex-row justify-end px-6 py-2">
          <IconButton label="Close photo" onPress={onClose}>
            <X size={20} color={gold} />
          </IconButton>
        </View>
        {photo ? <Image source={{ uri: photo.uri }} style={FILL} contentFit="contain" accessibilityLabel="Photo" /> : null}
      </View>
    </Modal>
  );
}
