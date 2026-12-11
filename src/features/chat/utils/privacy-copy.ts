/**
 * What the green shield on a cloud reply says. Zero data retention, in plain
 * words. The brain is software on the provider's machines and "kept" is the
 * promise, so the copy never says anyone "reads" a message: that reads as a
 * person. Every call Samwell Cloud makes asks OpenRouter for zero-retention
 * endpoints only, and is refused rather than sent anywhere else
 * (`server/src/openrouter.ts`); the server keeps usage, never words. Web
 * search is the one thing outside it: the search engine sees the query, under
 * its own policy, which OpenRouter's own docs call out. Change this only
 * alongside the server.
 *
 * One short line to a point, since it is read before sending something private.
 *
 * Pure, so it can be tested on its own.
 */
import type { InfoContent } from '@/components/info-sheet';

export const PRIVACY_INFO: InfoContent = {
  label: 'SAMWELL CLOUD',
  title: 'Nothing you say is kept',
  line: 'Samwell only uses brains that promise this.',
  points: [
    'Your message goes to the brain, which answers and keeps nothing.',
    'Nobody can read it later, and it never trains an AI.',
    'Our server only counts the neurons used.',
    'Your chats are saved on this phone.',
  ],
  notice: {
    title: 'Web searches',
    body: 'The search engine sees only his search words, and keeps them under its own rules.',
  },
};
