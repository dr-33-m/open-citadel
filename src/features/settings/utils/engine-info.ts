/**
 * What the "i" on Samwell's on-device and cloud cards says. A few short
 * points each: what it is, and what is worth knowing before choosing it.
 *
 * Pure, so it can be tested on its own.
 */
import type { InfoContent } from '@/components/info-sheet';

export type EngineMode = 'offline' | 'cloud';

export const ENGINE_INFO: Record<EngineMode, InfoContent> = {
  offline: {
    label: 'OFFLINE',
    title: 'Samwell on your device.',
    points: [
      'He runs entirely on your device. Nothing you say leaves your phone.',
      'Works anywhere, with no internet.',
      'No usage limits, and free.',
      'He is bound by your phone, so he uses a smaller brain than the cloud.',
      'Compass is not available offline.',
    ],
    notice: {
      title: 'Best for chat',
      body: 'On-device brains are good at conversation, but may struggle to do things for you in Open Citadel. To use everything it offers, switch to Samwell Cloud.',
    },
  },
  cloud: {
    label: 'CLOUD',
    title: 'Samwell in the cloud.',
    points: [
      'Every plan has the same brains. A bigger plan just gives you more neurons.',
      'Deeper thinking and sharper insight than any phone can manage.',
      'Compass, for your goals, is only here.',
      'Your chats and books stay on your phone. Only what each answer needs is sent, and none of it is kept.',
      'Needs an internet connection.',
    ],
  },
};
