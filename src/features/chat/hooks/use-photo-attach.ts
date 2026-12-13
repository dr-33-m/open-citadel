/**
 * Putting photos on the message being written, and taking them off.
 *
 * Actions only, like `use-chat-sessions`: each reads the stores when it runs,
 * so holding them redraws nothing. Everything that goes wrong is a toast, and
 * what has been typed is never touched.
 */
import { Linking } from 'react-native';
import { MAX_IMAGES_PER_MESSAGE } from 'samwell-shared';

import { Cloud, Settings } from '@/components/icons';
import { dismissToast, showToast } from '@/components/toast/toast-provider';
import { leftOutMessage, PHOTO_FAILED_MESSAGE, PHOTO_LIMIT_MESSAGE } from '@/features/chat/utils/photos';
import { reportHandled } from '@/lib/observe';
import { deleteImageFile } from '@/services/chat-image-files';
import { pickPhotos, type PhotoSource } from '@/services/photo-pick';
import { useSamwellSessionStore } from '@/stores/samwell-session';
import { useSettingsStore } from '@/stores/settings';

const TOAST = 'photos';
const session = () => useSamwellSessionStore.getState();

/** Gemma on the phone cannot see. Says so, with the way to the one who can. */
export function sayPhotosNeedCloud(): void {
  showToast({
    key: TOAST,
    message: 'Samwell on your phone cannot see photos.',
    actionIcon: Cloud,
    actionLabel: 'Use Samwell Cloud',
    onActionPress: () => {
      dismissToast(TOAST);
      void useSettingsStore.getState().setSamwellMode('cloud');
    },
  });
}

export function sayPhotoLimit(): void {
  showToast({ key: TOAST, message: PHOTO_LIMIT_MESSAGE });
}

export async function addPhotos(source: PhotoSource): Promise<void> {
  const room = MAX_IMAGES_PER_MESSAGE - session().photos.length;
  if (room <= 0) return sayPhotoLimit();
  try {
    const pick = await pickPhotos(source, room, () => session().set({ addingPhotos: true }));
    if (pick.kind === 'denied') {
      showToast({
        key: TOAST,
        message: 'Open Citadel is not allowed to use the camera.',
        actionIcon: Settings,
        actionLabel: 'Open settings',
        onActionPress: () => void Linking.openSettings(),
      });
    }
    if (pick.kind !== 'picked') return;
    session().set({ photos: [...session().photos, ...pick.photos].slice(0, MAX_IMAGES_PER_MESSAGE) });
    const message = leftOutMessage(pick.leftOut);
    if (message) showToast({ key: TOAST, message });
  } catch (error) {
    reportHandled('samwell.add_photo', error);
    showToast({ key: TOAST, message: PHOTO_FAILED_MESSAGE });
  } finally {
    session().set({ addingPhotos: false });
  }
}

export function removePhoto(id: string): void {
  const photo = session().photos.find((p) => p.id === id);
  if (!photo) return;
  session().set({ photos: session().photos.filter((p) => p.id !== id) });
  deleteImageFile(photo.uri);
}
