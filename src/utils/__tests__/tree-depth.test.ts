import { describe, expect, it } from 'vitest';

import { extractArticle } from '@/services/blogs/full-text';
import { toXhtmlBody } from '@/services/blogs/epub/xhtml';
import { parseHtmlTranscript } from '@/services/podcasts/transcript/parse-text';
import { deeperThan } from '@/utils/tree-depth';

const WORDS = `<p>${'A sentence with some words, and more of them. '.repeat(20)}</p>`.repeat(5);
const page = (depth: number) => `<html><body>${'<div>'.repeat(depth)}${WORDS}${'</div>'.repeat(depth)}</body></html>`;

describe('deeperThan', () => {
  it('counts levels, not nodes', () => {
    expect(deeperThan({ children: Array.from({ length: 50 }, () => ({})) }, 1)).toBe(false);
    expect(deeperThan({ children: [{ children: [{}] }] }, 1)).toBe(true);
    expect(deeperThan({ children: [{ children: [{}] }] }, 2)).toBe(false);
  });
});

describe('a page nested thousands deep', () => {
  it('is refused by every reader of one, and an ordinary page is not', async () => {
    expect(await extractArticle(page(20_000))).toBeNull();
    expect(parseHtmlTranscript(page(20_000))).toBeNull();
    expect(() => toXhtmlBody(page(20_000), 'https://a.example/')).toThrow('put together in a way');

    expect(await extractArticle(page(100))).toContain('A sentence');
    expect(parseHtmlTranscript(page(100))).not.toBeNull();
    expect(toXhtmlBody(page(100), 'https://a.example/')).toContain('A sentence');
  });
});
