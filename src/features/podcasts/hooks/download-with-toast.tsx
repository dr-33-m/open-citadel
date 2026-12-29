import React from 'react';

import { dismissToast, showToast } from '@/components/toast/toast-provider';
import { DownloadToastStop } from '@/features/podcasts/components/download-toast-stop';
import * as actions from '@/services/podcasts/actions';
import { isPending, onDownloadSettled, type DownloadOutcome } from '@/services/podcasts/download-queue';
import type { EpisodeItem } from '@/services/podcasts/records';

type DownloadedEpisode = Pick<EpisodeItem, 'id' | 'title'>;

const toastKey = (id: string) => `download:${id}`;

/**
 * Starts a download and follows it in a toast: "Downloading" with the
 * progress square to stop it from, then "Downloaded" once it is on the
 * device. Each download has its own toast, keyed by episode, so several at
 * once stack rather than writing over each other.
 *
 * For a download started from a menu, which otherwise closes and leaves no
 * sign anything happened. A row's own button already shows its progress.
 */
export function downloadWithToast(episode: DownloadedEpisode): void {
  const { id, title } = episode;
  const key = toastKey(id);
  showToast({
    key,
    message: `Downloading ${title}`,
    accessory: <DownloadToastStop episodeId={id} title={title} onStop={() => void actions.removeDownload([id])} />,
  });
  follow(episode, (outcome) => {
    if (outcome === 'downloaded') showToast({ key, message: `Downloaded ${title}`, tone: 'success' });
    else if (outcome === 'failed') sayFailed(episode);
    else dismissToast(key);
  });
}

/**
 * Starts a download from a control that draws its own progress (a row's
 * button, the episode page's tile), and speaks only if it fails: a failed
 * download leaves the Downloads list, so nothing there would say why.
 */
export function downloadFromControl(episode: DownloadedEpisode): void {
  follow(episode, (outcome) => {
    if (outcome === 'failed') sayFailed(episode);
  });
}

function sayFailed({ id, title }: DownloadedEpisode): void {
  showToast({ key: toastKey(id), message: `Couldn't download ${title}` });
}

/** Queues a download and says how it ended, once. */
function follow({ id }: DownloadedEpisode, onEnd: (outcome: DownloadOutcome) => void): void {
  // Listening before the download is queued, so a quick end is never missed.
  const stopListening = onDownloadSettled((settledId, outcome) => {
    if (settledId !== id) return;
    stopListening();
    onEnd(outcome);
  });

  actions.download([id]).then(
    (queued) => {
      // Already on its way (a second press, or the row's own button): the
      // download running is the one followed here, and its end arrives
      // as any other would.
      if (queued.includes(id) || isPending(id)) return;
      // Already on the device: there is nothing to follow.
      stopListening();
      onEnd('cancelled');
    },
    () => {
      stopListening();
      onEnd('failed');
    },
  );
}
