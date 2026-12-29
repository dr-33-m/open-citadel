import { Inflate } from 'pako';

/** Bigger than any chapter or cover. A few kilobytes can be made to unpack to gigabytes, which ends the app. */
export const MAX_INFLATED_BYTES = 64 * 1024 * 1024;

/**
 * Deflated bytes unpacked, stopped as soon as they pass `most`: what a file
 * says about its own size is not believed, so what comes out is counted.
 */
export function inflateCapped(data: Uint8Array, most = MAX_INFLATED_BYTES): Uint8Array {
  const pieces: Uint8Array[] = [];
  let total = 0;
  const inflater = new Inflate({ raw: true, chunkSize: 64 * 1024 });
  inflater.onData = (piece) => {
    total += piece.length;
    if (total > most) throw new Error('This file unpacks to more than a book could hold.');
    pieces.push(piece);
  };
  inflater.push(data, true);
  if (inflater.err) throw new Error(inflater.msg || `Damaged data (${inflater.err})`);
  if (pieces.length === 1) return pieces[0]!;
  const whole = new Uint8Array(total);
  let at = 0;
  for (const piece of pieces) {
    whole.set(piece, at);
    at += piece.length;
  }
  return whole;
}
