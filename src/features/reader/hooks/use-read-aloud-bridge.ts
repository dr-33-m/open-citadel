/**
 * The one answerer Readium's native engine talks to, whichever voice reads.
 *
 * The engine asks JS for every sentence and does not know which voice is
 * behind it (`readerVoiceId` starts it with none for Supertonic, Paradee and cloud
 * voices alike). This reads the setting at the moment of each request and
 * hands it to the cloud session or the on-device synthesizer, so switching
 * between them while a book is open needs no restart: the next sentence is
 * simply answered by the other one.
 */
import { useCallback } from 'react';

import type { ReadiumViewRef, TTSSynthesisRequest, TTSUpcomingEvent } from '@dr33m/react-native-readium';

import { showToast } from '@/components/toast/toast-provider';
import { useCloudVoiceBridge } from '@/features/reader/hooks/use-cloud-voice-bridge';
import { useKokoroTtsBridge } from '@/features/reader/hooks/use-kokoro-tts-bridge';
import { isCloudBarred } from '@/services/blogs/cloud-permission';
import { isCloudVoice } from '@/services/device-tts/catalogue';
import { useSettingsStore } from '@/stores/settings';

const BARRED_TOAST = 'reader-cloud-barred';

export function useReadAloudBridge(readerRef: React.RefObject<ReadiumViewRef | null>, bookId: string | undefined) {
  const device = useKokoroTtsBridge(readerRef);
  const cloud = useCloudVoiceBridge(readerRef, bookId);
  // The stable functions, not the objects around them, so the handlers handed
  // to the native view keep their identity across this screen's renders.
  const { onSynthesisRequest: deviceRequest, onSynthesisCancel: deviceCancel, onUpcoming: deviceUpcoming } = device;
  const { request: cloudRequest, cancel: cloudCancel, utterance: cloudUtterance, upcoming: cloudUpcoming } = cloud;

  /** A post whose publisher keeps it from the cloud, asked at each request: the publisher may ask while it is open. */
  const barred = useCallback(() => bookId !== undefined && isCloudBarred(bookId), [bookId]);

  const onSynthesisRequest = useCallback(
    (request: TTSSynthesisRequest) => {
      if (!isCloudVoice(useSettingsStore.getState().ttsVoice)) return deviceRequest(request);
      if (!barred()) return cloudRequest(request);
      // Failing a request is what hands the book to the phone's own voice
      // (see `use-cloud-voice-failure.ts`).
      showToast({ key: BARRED_TOAST, message: "Its publisher asks that it is not read in a cloud voice, so your phone's voice reads it." });
      readerRef.current?.ttsSynthesisFailed(request.requestId, 'Kept from cloud voices by its publisher.');
    },
    [barred, cloudRequest, deviceRequest, readerRef],
  );

  const onSynthesisCancel = useCallback(
    (requestId: string) => {
      cloudCancel(requestId);
      deviceCancel();
    },
    [cloudCancel, deviceCancel],
  );

  /** Feeds the cloud voice's lookahead from each utterance Readium moves to. */
  const onUtterance = useCallback(
    (after: string | null | undefined) => {
      if (isCloudVoice(useSettingsStore.getState().ttsVoice) && !barred()) cloudUtterance(after);
    },
    [barred, cloudUtterance],
  );

  /**
   * Readium's word on what it will ask for next, on a build whose patch sends
   * it. The cloud voice fetches it ahead; an Enhanced voice makes it while
   * the current sentence plays.
   */
  const onUpcoming = useCallback(
    (event: TTSUpcomingEvent) => {
      if (!isCloudVoice(useSettingsStore.getState().ttsVoice)) deviceUpcoming(event);
      else if (!barred()) cloudUpcoming(event);
    },
    [barred, cloudUpcoming, deviceUpcoming],
  );

  return { onSynthesisRequest, onSynthesisCancel, onUtterance, onUpcoming, device, cloud };
}
