import React from 'react';
import { useWindowDimensions, type View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openListHeight, openStartIndex } from '@/features/tts/utils/voice-rows';
import type { DeviceVoiceRow } from '@/utils/device-voices';

/**
 * Opening and closing the voice list. It is measured on the press, so it fills
 * whatever room this screen has under it: that differs by the phone, and by
 * which controls the kind of voice puts above the list.
 */
export function useVoiceListOpen(rows: DeviceVoiceRow[], selected: string) {
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const ref = React.useRef<View>(null);
  /** The open list's height and first row; null while it is closed. */
  const [opened, setOpened] = React.useState<{ height: number; startAt: number } | null>(null);

  const toggle = () => {
    if (opened) {
      setOpened(null);
      return;
    }
    ref.current?.measureInWindow((_x, top) => {
      const height = openListHeight({ windowHeight, top, bottomInset: bottom, fontScale });
      setOpened({ height, startAt: openStartIndex(rows, selected, height, fontScale) });
    });
  };

  return { ref, opened, toggle };
}
