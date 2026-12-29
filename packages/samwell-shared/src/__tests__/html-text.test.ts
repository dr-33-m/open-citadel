import { describe, expect, it } from 'vitest';

import { elementTexts, firstElementText, openingTags, stripMarkup, unwrapCdata, type StripOptions } from '../html-text';

const plain: StripOptions = {
  skip: new Set(['script', 'style']),
  tagText: (name, closing) => (name === 'br' || (closing && name === 'p') ? '\n' : undefined),
  otherText: ' ',
};

describe('stripMarkup', () => {
  it('drops tags, comments and skipped elements, and breaks lines where asked', () => {
    expect(stripMarkup('<!-- c --><p>One <b>two</b></p><script>x()</script><p>three<br>four</p>', plain)).toBe(
      '  One  two \n  three\nfour\n',
    );
  });

  it('can turn tags into nothing, and break on opening tags too', () => {
    const glued: StripOptions = { ...plain, tagText: (name) => (name === 'p' ? ' ' : undefined), otherText: '' };
    expect(stripMarkup('<p>a<b>b</b></p>c', glued)).toBe(' ab c');
  });

  it('keeps what is not a tag, and a script that never closes is only markup', () => {
    expect(stripMarkup('1 < 2 so', plain)).toBe('1 < 2 so');
    expect(stripMarkup('a<script>never closed', plain)).toBe('a never closed');
  });

  it('matches the end tag in any case, and an element name is not a prefix match', () => {
    expect(stripMarkup('x<SCRIPT>bad()</ScRiPt>y<scripted>z</scripted>', plain)).toBe('x y z ');
  });
});

describe('firstElementText', () => {
  it('gives the text of the first element of that name, and is not fooled by a longer name', () => {
    expect(firstElementText('<head><title lang="en">A &amp; B</title></head>', 'title')).toBe('A &amp; B');
    expect(firstElementText('<titles>no</titles><TITLE>yes</TITLE>', 'title')).toBe('yes');
  });
  it('is undefined when there is none, or it never closes', () => {
    expect(firstElementText('<p>x</p>', 'title')).toBeUndefined();
    expect(firstElementText('<title>never closed', 'title')).toBeUndefined();
  });
  it('takes a moment on a page of unclosed titles', () => {
    const started = Date.now();
    expect(firstElementText('<title>'.repeat(200_000), 'title')).toBeUndefined();
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});

describe('stripMarkup on input built to be slow', () => {
  const shapes: [string, string][] = [
    ['openings with no end', '<'.repeat(400_000)],
    ['comments that never close', '<!--'.repeat(100_000)],
    ['scripts that never close', '<script>'.repeat(60_000)],
    ['tags with long names', '<aaaaaaaaaaaaaaaaaaaaaaaa '.repeat(60_000)],
    ['alternating closed and open', '<script>x</script><'.repeat(60_000)],
  ];
  it.each(shapes)('takes a moment, not minutes, on %s', (_name, html) => {
    const started = Date.now();
    stripMarkup(`<p>start</p>${html}<p>end</p>`, plain);
    expect(Date.now() - started).toBeLessThan(1_500);
  });
});

describe('text whose lower case is longer than it is', () => {
  // `İ`.toLowerCase() is two characters.
  const turkish = 'İİİİİİ';
  it('does not move where a tag begins', () => {
    expect(stripMarkup(`${turkish}<SCRIPT>bad()</SCRIPT><p>ok</p>`, plain)).toBe(`${turkish}  ok\n`);
    expect(firstElementText(`${turkish}<Title>Kitap</Title>`, 'title')).toBe('Kitap');
    expect(openingTags(`${turkish}<ITEM id="a">`, 'item')).toEqual(['<ITEM id="a">']);
    expect(elementTexts(`${turkish}<dc:Title>x</dc:Title>`, 'dc:title')).toEqual(['x']);
  });
});

describe('openingTags, elementTexts and unwrapCdata', () => {
  it('give each tag whole, and do not take a longer name for the name', () => {
    expect(openingTags('<item a="1"/><itemref b="2"/><item\nc="3">', 'item')).toEqual(['<item a="1"/>', '<item\nc="3">']);
    expect(elementTexts('<s:x>1</s:x><s:xy>no</s:xy><s:x a="b">2</s:x>', 's:x')).toEqual(['1', '2']);
    expect(unwrapCdata('a<![CDATA[<b>]]>c<![CDATA[d]]>')).toBe('a<b>cd');
    expect(unwrapCdata('a<![CDATA[open')).toBe('a<![CDATA[open');
  });
  it('take a moment on nothing but openings', () => {
    const started = Date.now();
    openingTags('<item '.repeat(100_000), 'item');
    elementTexts('<dc:title>'.repeat(100_000), 'dc:title');
    unwrapCdata('<![CDATA['.repeat(100_000));
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});
