import { describe, expect, it } from 'vitest';

import { withoutImages } from '@/utils/reply-images';

describe('withoutImages', () => {
  it('leaves a reply with no pictures exactly as it was', () => {
    const text = 'A **plain** reply with a [link](https://example.com) and a list:\n\n- one\n- two';
    expect(withoutImages(text)).toBe(text);
  });

  it('replaces a picture with its description, so nothing is fetched', () => {
    expect(withoutImages('Look: ![a cat](https://evil.example/x.png?secret=1) done')).toBe('Look: a cat done');
    expect(withoutImages('![](https://evil.example/pixel.gif)')).toBe('');
    expect(withoutImages('![logo](https://e.example/a.png "title")')).toBe('logo');
  });

  it('handles an address with brackets in it, a reference form, and several pictures', () => {
    expect(withoutImages('![a](https://e.example/a_(1).png) and ![b](https://e.example/b.png)')).toBe('a and b');
    expect(withoutImages('![alt][ref]\n\n[ref]: https://e.example/r.png')).toBe('alt\n\n[ref]: https://e.example/r.png');
  });

  it('keeps links, and leaves pictures inside code as the code it is', () => {
    expect(withoutImages('See [this](https://example.com/a.png).')).toBe('See [this](https://example.com/a.png).');
    expect(withoutImages('Write `![x](y)` for a picture.')).toBe('Write `![x](y)` for a picture.');
    expect(withoutImages('```md\n![x](https://e.example/p.png)\n```')).toBe('```md\n![x](https://e.example/p.png)\n```');
  });
});
