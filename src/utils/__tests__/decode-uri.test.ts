import { expect, it } from 'vitest';

import { decodeUri } from '@/utils/decode-uri';

it('decodes what is encoded, and leaves a stray % as it was', () => {
  expect(decodeUri('My%20Book.epub')).toBe('My Book.epub');
  expect(decodeUri('100%.epub')).toBe('100%.epub');
});
