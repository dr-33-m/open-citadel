/**
 * WebVTT: cues of `start --> end` and text, a speaker given by a `<v Name>`
 * voice tag. Pure.
 */
import type { TranscriptDoc } from 'samwell-shared';

import { docFromPieces, parseClock, plainText, type Piece } from '@/services/podcasts/transcript/cues';

const TIMING = /^\s*([\d:.,]+)\s+-->\s+([\d:.,]+)/;

/** Who a cue's voice tag names (`<v Ada>`, `<v.loud Ada>`). The tag is cut out first, so only it is matched. */
function voiceOf(cue: string): string | null {
  const open = cue.search(/<v[.\s]/);
  const close = open === -1 ? -1 : cue.indexOf('>', open);
  if (close === -1) return null;
  return /^<v(?:\.[^\s>]+)?\s+([^>]+)>$/.exec(cue.slice(open, close + 1))?.[1]?.trim() || null;
}

export function parseVttTranscript(body: string): TranscriptDoc | null {
  const blocks = body.replace(/\r\n?/g, '\n').split(/\n{2,}/);
  const pieces: Piece[] = [];
  for (const block of blocks) {
    const lines = block.split('\n');
    const at = lines.findIndex((line) => TIMING.test(line));
    if (at < 0) continue;
    const [, from, to] = TIMING.exec(lines[at]) as RegExpExecArray;
    const raw = lines.slice(at + 1).join(' ');
    pieces.push({
      start: parseClock(from) ?? 0,
      end: parseClock(to) ?? 0,
      speaker: voiceOf(raw),
      text: plainText(raw),
    });
  }
  const doc = docFromPieces(pieces);
  return doc.segments.length > 0 ? doc : null;
}
