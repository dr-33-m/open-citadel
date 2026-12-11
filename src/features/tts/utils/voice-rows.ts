/**
 * What the voice list shows while it is closed, and how many voices there are
 * to open it for.
 *
 * Pure, so it can be tested on its own.
 */
import type { DeviceVoice, DeviceVoiceRow } from '@/utils/device-voices';

/** How many voices are on the page before "All voices". */
export const VOICES_ON_PAGE = 5;

type VoiceRow = Extract<DeviceVoiceRow, { kind: 'voice' }>;

function voicesIn(rows: readonly DeviceVoiceRow[]): VoiceRow[] {
  return rows.filter((row): row is VoiceRow => row.kind === 'voice');
}

/**
 * The first few voices, without their headings, with the chosen one always
 * among them. Choosing one already shown moves nothing.
 */
export function closedRows(rows: readonly DeviceVoiceRow[], selected: DeviceVoice['identifier'], count = VOICES_ON_PAGE): VoiceRow[] {
  const voices = voicesIn(rows);
  const first = voices.slice(0, count);
  if (first.some((row) => row.voice.identifier === selected)) return first;
  const chosen = voices.find((row) => row.voice.identifier === selected);
  return chosen ? [...first.slice(0, count - 1), chosen] : first;
}

/** How many voices there are. "System default" is a way of not choosing, so it is not one. */
export function voiceCount(rows: readonly DeviceVoiceRow[]): number {
  return voicesIn(rows).filter((row) => row.voice.identifier !== '').length;
}
