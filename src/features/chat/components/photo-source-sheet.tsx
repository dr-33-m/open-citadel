import React from 'react';
import { View } from 'react-native';

import { Camera, Images, type LucideIcon } from '@/components/icons';
import { MenuList, type MenuRow } from '@/components/menu-list';
import { ThemedText } from '@/components/themed-text';
import { Sheet } from '@/components/ui/sheet';
import { useThemeTokens } from '@/hooks/use-theme-tokens';
import type { PhotoSource } from '@/services/photo-pick';

const ROWS: MenuRow<PhotoSource>[] = [
  { key: 'library', label: 'Choose from your photos' },
  { key: 'camera', label: 'Take a photo' },
];
const ICONS: Record<PhotoSource, LucideIcon> = { library: Images, camera: Camera };

type PhotoSourceSheetProps = {
  visible: boolean;
  onClose: () => void;
  onChoose: (source: PhotoSource) => void;
};

/** Where the photo comes from. */
export function PhotoSourceSheet({ visible, onClose, onChoose }: PhotoSourceSheetProps) {
  const tokens = useThemeTokens();
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View className="gap-4">
        <ThemedText type="bodySm" color={tokens['--color-muted-foreground']} className="px-4">
          A photo goes to Samwell only when you send it.
        </ThemedText>
        <MenuList rows={ROWS} icons={ICONS} onSelect={onChoose} />
      </View>
    </Sheet>
  );
}
