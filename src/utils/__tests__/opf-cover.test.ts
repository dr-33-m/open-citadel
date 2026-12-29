import { describe, expect, it } from 'vitest';

import { coverHrefById } from '@/utils/opf-cover';

const opf = (items: string) => `<package><manifest>${items}</manifest></package>`;

describe('coverHrefById', () => {
  it('finds the item whichever order its attributes come in', () => {
    expect(coverHrefById(opf('<item id="cover" href="images/c.jpg" media-type="image/jpeg"/>'), 'cover')).toBe('images/c.jpg');
    expect(coverHrefById(opf('<item href="images/c.jpg" media-type="image/jpeg" id="cover"/>'), 'cover')).toBe('images/c.jpg');
  });

  it('picks the right item among several, and says null when there is none', () => {
    const items = '<item id="a" href="a.xhtml"/><item id="cover-img" href="c.png"/><item id="b" href="b.xhtml"/>';
    expect(coverHrefById(opf(items), 'cover-img')).toBe('c.png');
    expect(coverHrefById(opf(items), 'missing')).toBeNull();
    expect(coverHrefById(opf('<item id="x"/>'), 'x')).toBeNull();
  });

  it('treats an id full of pattern characters as the text it is', () => {
    expect(coverHrefById(opf('<item id="a.b" href="dot.png"/><item id="axb" href="x.png"/>'), 'a.b')).toBe('dot.png');
    expect(coverHrefById(opf('<item id="c++" href="p.png"/>'), 'c++')).toBe('p.png');
  });

  it('does not stall on an id built to make a pattern backtrack', () => {
    const items = `<item id="${'a'.repeat(5000)}" href="x.png"/>`.repeat(20);
    const started = Date.now();
    expect(coverHrefById(opf(items), '(a*)*b')).toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
