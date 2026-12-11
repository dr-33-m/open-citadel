/**
 * What the transcript sheet's "i" says: who writes it, what it costs, and
 * what stays where. One short line to a point.
 *
 * Pure, so it can be tested on its own.
 */
import type { InfoContent } from '@/components/info-sheet';

export const TRANSCRIBE_INFO: InfoContent = {
  label: 'TRANSCRIPTS',
  title: 'How transcribing works',
  line: 'ElevenLabs Scribe writes down every word, and Samwell works out who is speaking.',
  points: [
    'Every line is marked with its speaker and its time.',
    "ElevenLabs is given the episode's address and fetches the audio from the show itself.",
    'Ads that differ between downloads are matched to the copy you hear.',
    'The transcript stays on this phone. The server keeps no copy once it arrives.',
    'You are charged the real cost, and only when the transcript arrives.',
    'If it fails or you stop it, nothing is charged.',
  ],
};
