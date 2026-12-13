/**
 * What the voice list shows while it is closed, how many voices there are to
 * open it for, and how tall it opens.
 *
 * Pure, so it can be tested on its own.
 */
import type { DeviceVoice, DeviceVoiceRow } from '@/utils/device-voices';

/** How many voices are on the page before "All voices". */
export const VOICES_ON_PAGE = 5;

/** About one row, and the row under the list that closes it again. */
const ROW = 69;
const CLOSE_ROW = 48;
/** The least the open list shows: more than it did closed, with a half row to say there is more. */
const LEAST_ROWS = 5.5;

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

/**
 * How tall the open list is: from where it starts down to the bottom of the
 * screen, leaving room for the row that closes it. A list that starts too low
 * for that keeps its least height, and the page scrolls to the rest.
 */
export function openListHeight({
  windowHeight,
  top,
  bottomInset,
  fontScale,
}: {
  windowHeight: number;
  top: number;
  bottomInset: number;
  fontScale: number;
}): number {
  const toBottom = windowHeight - top - bottomInset - CLOSE_ROW * fontScale;
  return Math.round(Math.max(toBottom, ROW * LEAST_ROWS * fontScale));
}

/** Where the open list starts scrolled to: the top, or just above the chosen voice if it would be out of sight. */
export function openStartIndex(rows: readonly DeviceVoiceRow[], selected: DeviceVoice['identifier'], height: number, fontScale: number): number {
  const chosenAt = rows.findIndex((row) => row.kind === 'voice' && row.voice.identifier === selected);
  return chosenAt >= Math.floor(height / (ROW * fontScale)) ? chosenAt - 1 : 0;
}
