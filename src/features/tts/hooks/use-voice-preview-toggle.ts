import { useCallback, useEffect, useRef } from 'react';

import { useOnScreen } from '@/components/kept-alive';
import type { DeviceVoice } from '@/utils/device-voices';

/**
 * Trying a voice in the list: the part every kind of voice does the same way
 * (the phone's own, the Enhanced ones, a cloud kind's). What differs between
 * them is only what a sample is, which the caller hands in.
 *
 * - The play mark on the voice that is playing stops it; on any other, it
 *   plays that one. Read through a ref so the handler keeps one identity: the
 *   rows are memoised on it, and a handler remade each time a sample started
 *   or ended redrew every row in the list for a change that concerns one.
 * - A pane put away rather than removed (`KeptAlive`) stops the sample: it
 *   must not play on under whatever took its place.
 *
 * `start` and `stop` should each keep one identity.
 */
export function useVoicePreviewToggle({
  previewing,
  start,
  stop,
}: {
  /** The voice whose sample is playing, by identifier. */
  previewing: string | null;
  /** Play this voice's sample. */
  start: (voice: DeviceVoice) => void | Promise<void>;
  stop: () => void;
}) {
  const onScreen = useOnScreen();
  useEffect(() => {
    if (!onScreen) stop();
  }, [onScreen, stop]);

  const playing = useRef(previewing);
  useEffect(() => {
    playing.current = previewing;
  }, [previewing]);

  return useCallback(
    (voice: DeviceVoice) => {
      if (playing.current === voice.identifier) stop();
      else void start(voice);
    },
    [start, stop],
  );
}
