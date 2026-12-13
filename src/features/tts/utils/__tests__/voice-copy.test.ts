import { describe, expect, it } from 'vitest';

import {
  LITE_SPEED_FIXED,
  CLOUD_PLANS_ELSEWHERE,
  CLOUD_INFO,
  CLOUD_SPEED_FIXED,
  ENHANCED_UNSUPPORTED,
  ON_DEVICE_KINDS,
  onDeviceKindName,
  voiceKindName,
} from '../voice-copy';

describe('the cloud sheet', () => {
  it('keeps each point to a line', () => {
    for (const point of CLOUD_INFO.points) expect(point.split(/\s+/).length, point).toBeLessThanOrEqual(14);
  });
});

describe('the on-device kinds', () => {
  it('climbs from Lite to Enhanced', () => {
    expect(ON_DEVICE_KINDS.map((kind) => kind.mode)).toEqual(['native', 'ai']);
  });

  it('names each by what it asks of the phone', () => {
    expect(onDeviceKindName('native')).toBe('Lite');
    expect(onDeviceKindName('ai')).toBe('Enhanced');
  });

  it('climbs on to Cloud', () => {
    expect(voiceKindName('cloud')).toBe('Cloud');
    expect(voiceKindName('native')).toBe('Lite');
  });
});

describe('what each chip says under its name', () => {
  it('says what each kind is like', () => {
    expect(ON_DEVICE_KINDS.map((kind) => kind.detail)).toEqual(['WORKS ON MOST PHONES', 'SOUNDS MORE HUMAN']);
  });
});

describe('the copy', () => {
  it('never uses an em dash', () => {
    const lines = [
      LITE_SPEED_FIXED,
      CLOUD_PLANS_ELSEWHERE,
      CLOUD_INFO.title,
      ...CLOUD_INFO.points,
      CLOUD_SPEED_FIXED,
      ENHANCED_UNSUPPORTED,
      ...ON_DEVICE_KINDS.map((kind) => kind.detail),
    ];
    for (const line of lines) expect(line).not.toMatch(/—/);
  });
});
