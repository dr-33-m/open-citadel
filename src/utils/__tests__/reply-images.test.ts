import { describe, expect, it } from 'vitest';

import { withoutImages } from '@/utils/reply-images';

describe('withoutImages', () => {
  it('leaves a reply with no pictures exactly as it was', () => {
    const text = 'A **plain** reply with a [link](https://example.com), and a shout!\n\n- one\n- two';
    expect(withoutImages(text)).toBe(text);
  });

  it('turns every picture into a link that is never fetched', () => {
    expect(withoutImages('Look: ![a cat](https://evil.example/x.png?secret=1) done')).toBe(
      'Look: \\![a cat](https://evil.example/x.png?secret=1) done',
    );
    expect(withoutImages('![](https://evil.example/pixel.gif)')).toBe('\\![](https://evil.example/pixel.gif)');
  });

  it('catches the forms a pattern for pictures missed', () => {
    // Brackets in the description, a line break in it, and a reference defined elsewhere.
    expect(withoutImages('![[a]](https://e.example/a.png)')).toBe('\\![[a]](https://e.example/a.png)');
    expect(withoutImages('![a\nb](https://e.example/b.png)')).toBe('\\![a\nb](https://e.example/b.png)');
    expect(withoutImages('![a]\n\n[a]: https://e.example/r.png')).toBe('\\![a]\n\n[a]: https://e.example/r.png');
    expect(withoutImages('![x][y] and ![z]')).toBe('\\![x][y] and \\![z]');
  });

  it('catches pictures side by side, and one after an escaped backslash', () => {
    expect(withoutImages('![![a](https://e.example/a.png)')).toBe('\\![\\![a](https://e.example/a.png)');
    expect(withoutImages('\\\\![a](https://e.example/a.png)')).toBe('\\\\\\![a](https://e.example/a.png)');
  });

  it('does not escape twice', () => {
    expect(withoutImages('\\![already](u)')).toBe('\\![already](u)');
  });

  it('parts the two characters in code, which the parser may not read as code', () => {
    expect(withoutImages('Write `![x](y)` for a picture.')).toBe('Write `! [x](y)` for a picture.');
    expect(withoutImages('```md\n![x](https://e.example/p.png)\n```')).toBe('```md\n! [x](https://e.example/p.png)\n```');
    // Neither of these is code to the parser, and both used to be drawn.
    expect(withoutImages('\\`![x](https://e.example/p.png)\\`')).not.toContain('![');
    expect(withoutImages('So ``` ![x](https://e.example/p.png)')).not.toContain('![');
  });
});
