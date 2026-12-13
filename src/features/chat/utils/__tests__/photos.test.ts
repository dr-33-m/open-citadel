import { describe, expect, it } from 'vitest';

import { leftOutMessage, PHOTO_FAILED_MESSAGE, PHOTO_LIMIT_MESSAGE, photoSize, photoToolDetail } from '../photos';

describe('the Photo tile', () => {
  it('says it needs the cloud on the phone’s own Samwell', () => {
    expect(photoToolDetail({ onDevice: true, added: 0 })).toBe('Cloud only');
  });

  it('counts what has been added', () => {
    expect(photoToolDetail({ onDevice: false, added: 0 })).toBe('None yet');
    expect(photoToolDetail({ onDevice: false, added: 2 })).toBe('2 of 4');
  });
});

describe('photos that were not added', () => {
  const none = { tooLarge: 0, failed: 0, overLimit: 0 };

  it('says nothing when they all were', () => {
    expect(leftOutMessage(none)).toBeNull();
  });

  it('says why, the worst first', () => {
    expect(leftOutMessage({ ...none, overLimit: 2 })).toBe(PHOTO_LIMIT_MESSAGE);
    expect(leftOutMessage({ ...none, tooLarge: 1 })).toBe('That photo is too big to send.');
    expect(leftOutMessage({ ...none, tooLarge: 2 })).toBe('2 photos are too big to send.');
    expect(leftOutMessage({ tooLarge: 1, failed: 1, overLimit: 1 })).toBe(PHOTO_FAILED_MESSAGE);
    expect(leftOutMessage({ ...none, failed: 3 })).toBe('3 photos could not be added.');
  });
});

describe('how big a photo is drawn in a message', () => {
  it('keeps the shape of one on its own', () => {
    expect(photoSize(1, { width: 1568, height: 1176 })).toEqual({ width: 220, height: 165 });
  });

  it('holds a very tall or very wide one within bounds', () => {
    expect(photoSize(1, { width: 500, height: 1568 }).height).toBe(280);
    expect(photoSize(1, { width: 1568, height: 200 }).height).toBe(120);
  });

  it('draws several as equal squares', () => {
    expect(photoSize(3, { width: 1568, height: 200 })).toEqual({ width: 108, height: 108 });
  });
});
