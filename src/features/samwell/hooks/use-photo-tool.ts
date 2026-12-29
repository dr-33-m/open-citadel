import React from 'react';
import { MAX_IMAGES_PER_MESSAGE } from 'samwell-shared';

import { ImagePlus } from '@/components/icons';
import type { ToolboxItem } from '@/components/samwell/samwell-toolbox';
import { sayPhotoLimit, sayPhotosNeedCloud } from '@/features/chat/hooks/use-photo-attach';
import { photoToolDetail } from '@/features/chat/utils/photos';
import { useSamwellSessionStore } from '@/stores/samwell-session';
import { useSamwellUiStore } from '@/stores/samwell-ui';

/**
 * The toolbox's Photo tile. A photo goes with one message, unlike a book, so
 * it can be added at any point in a chat. On the phone's own Samwell the tile
 * says why it cannot, and offers the cloud.
 */
export function usePhotoTool({ onDevice, busy }: { onDevice: boolean; busy: boolean }): ToolboxItem {
  const added = useSamwellSessionStore((s) => s.photos.length);
  const openSheet = useSamwellUiStore((s) => s.openSheet);

  return React.useMemo(() => {
    const press = () => {
      if (onDevice) sayPhotosNeedCloud();
      else if (added >= MAX_IMAGES_PER_MESSAGE) sayPhotoLimit();
      else openSheet('photo');
    };
    return {
      id: 'photo',
      icon: ImagePlus,
      label: 'Photo',
      detail: photoToolDetail({ onDevice, added }),
      active: added > 0,
      onPress: busy ? undefined : press,
    };
  }, [onDevice, busy, added, openSheet]);
}
