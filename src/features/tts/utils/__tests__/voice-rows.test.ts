import { describe, expect, it } from 'vitest';

import { closedRows, openListHeight, openStartIndex, voiceCount } from '@/features/tts/utils/voice-rows';
import type { DeviceVoiceRow } from '@/utils/device-voices';

const voice = (id: string): DeviceVoiceRow => ({
  kind: 'voice',
  key: id || 'default',
  voice: { identifier: id, name: id, language: '', quality: '' },
});
const heading: DeviceVoiceRow = { kind: 'header', key: 'h', title: 'UK' };
const rows = [voice('a'), voice('b'), heading, voice('c'), voice('d'), voice('e'), voice('f'), voice('g')];
const ids = (list: ReturnType<typeof closedRows>) => list.map((row) => row.voice.identifier);

describe('closedRows', () => {
  it('shows the first few voices, without headings', () => {
    expect(ids(closedRows(rows, 'b'))).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('brings in the chosen one from further down', () => {
    expect(ids(closedRows(rows, 'g'))).toEqual(['a', 'b', 'c', 'd', 'g']);
  });

  it('ignores a choice that is not in the list', () => {
    expect(ids(closedRows(rows, 'z'))).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(ids(closedRows([voice('a')], 'a'))).toEqual(['a']);
  });
});

describe('voiceCount', () => {
  it('counts voices, not headings or the system default', () => {
    expect(voiceCount(rows)).toBe(7);
    expect(voiceCount([voice(''), voice('a')])).toBe(1);
    expect(voiceCount([])).toBe(0);
  });
});

describe('openListHeight', () => {
  const screen = { windowHeight: 900, bottomInset: 24, fontScale: 1 };

  it('reaches the bottom of the screen, leaving room for the row that closes it', () => {
    expect(openListHeight({ ...screen, top: 300 })).toBe(900 - 300 - 24 - 48);
  });

  it('keeps a least height when the list starts low', () => {
    expect(openListHeight({ ...screen, top: 700 })).toBe(Math.round(69 * 5.5));
  });
});

describe('openStartIndex', () => {
  it('starts at the top when the chosen voice is in sight', () => {
    expect(openStartIndex(rows, 'c', 380, 1)).toBe(0);
  });

  it('starts just above a chosen voice that would be out of sight', () => {
    expect(openStartIndex(rows, 'g', 380, 1)).toBe(6);
  });
});
