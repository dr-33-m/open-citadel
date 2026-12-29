import { describe, expect, it } from 'vitest';

import { splitLines } from '@/features/podcasts/utils/transcript-lines';
import { firstImage, htmlToText } from '@/services/blogs/feed/text';
import { htmlToParagraphs, sectionTitle } from '@/services/book-text/paragraphs';
import { feedLinksInPage } from '@/services/blogs/feed-links';
import { pageReservesRights } from '@/services/blogs/full-text';
import { iconsInPage } from '@/services/blogs/site-icon';
import { parseVttTranscript } from '@/services/podcasts/transcript/parse-vtt';
import { decodeEntities } from '@/utils/html-entities';
import { parseShowNotes } from '@/services/podcasts/show-notes';
import { thoughtBeats } from '@/utils/thought-beats';

/*
 * What a feed, a book or a model hands the app is read on the thread that draws
 * the screen. Each of these used to take time that grew with the square of the
 * input on a certain shape, so the app froze on a hostile feed or EPUB. The
 * input is made worse than any real one, and what is checked is that the answer
 * comes back in a moment.
 */
const LIMIT_MS = 1_500;
const timed = (run: () => unknown) => {
  const started = Date.now();
  run();
  return Date.now() - started;
};

const shapes: [string, string][] = [
  ['openings with no end', '<'.repeat(300_000)],
  ['comments that never close', '<!--'.repeat(80_000)],
  ['scripts that never close', '<script>'.repeat(50_000)],
  ['images with no source', '<img alt="x" '.repeat(40_000)],
  ['links with no end', '<link '.repeat(50_000)],
  ['metas with no end', '<meta '.repeat(50_000)],
  ['voices with no end', '<v '.repeat(100_000)],
  ['titles that never close', '<title>'.repeat(50_000)],
];

describe.each(shapes)('with %s', (_name, hostile) => {
  const page = `<p>start</p>${hostile}<p>end</p>`;
  it('htmlToText returns', () => expect(timed(() => htmlToText(page))).toBeLessThan(LIMIT_MS));
  it('htmlToParagraphs returns', () => expect(timed(() => htmlToParagraphs(page))).toBeLessThan(LIMIT_MS));
  it('sectionTitle returns', () => expect(timed(() => sectionTitle(page))).toBeLessThan(LIMIT_MS));
  it('firstImage returns', () => expect(timed(() => firstImage(page, 'https://e.example/'))).toBeLessThan(LIMIT_MS));
  it('parseShowNotes returns', () => expect(timed(() => parseShowNotes(page))).toBeLessThan(LIMIT_MS));
  it('a page head is read', () => {
    expect(timed(() => feedLinksInPage(page, 'https://e.example/'))).toBeLessThan(LIMIT_MS);
    expect(timed(() => iconsInPage(page, 'https://e.example/'))).toBeLessThan(LIMIT_MS);
    expect(timed(() => pageReservesRights(page, null))).toBeLessThan(LIMIT_MS);
  });
  it('a transcript cue is read', () => {
    expect(timed(() => parseVttTranscript(`WEBVTT\n\n00:01.000 --> 00:02.000\n${page}`))).toBeLessThan(LIMIT_MS);
  });
});

describe('other long, odd input', () => {
  it('a thought that is one very long line', () => {
    expect(timed(() => thoughtBeats(`**${'a '.repeat(150_000)}`))).toBeLessThan(LIMIT_MS);
    expect(timed(() => thoughtBeats(`${' '.repeat(100_000)}x`))).toBeLessThan(LIMIT_MS);
  });
  it('a transcript that is a run of full stops', () => {
    expect(timed(() => splitLines('.'.repeat(200_000)))).toBeLessThan(LIMIT_MS);
    expect(timed(() => splitLines('!?'.repeat(100_000) + ' word'))).toBeLessThan(LIMIT_MS);
  });
});

describe('the answers for ordinary input are unchanged', () => {
  it('finds the first real picture in a post', () => {
    const html = '<p><img src="data:image/png;base64,AAA"><img width="1" src="https://t.example/p.gif"><IMG alt="a" SRC="/pic.jpg"></p>';
    expect(firstImage(html, 'https://blog.example/post')).toBe('https://blog.example/pic.jpg');
    expect(firstImage('<p>no pictures</p>', null)).toBeNull();
    expect(firstImage('<imgx src="https://e.example/a.png">', null)).toBeNull();
  });
});

describe('characters that do not exist', () => {
  it('are left as they were written, rather than thrown over', () => {
    expect(decodeEntities('a &#99999999; b &#x110000; c &#65;')).toBe('a &#99999999; b &#x110000; c A');
  });
});
