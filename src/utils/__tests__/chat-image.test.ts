import { imageStandIn } from 'samwell-shared';
import { describe, expect, it } from 'vitest';

import { resizeToSend, spokenContent } from '../chat-image';

describe('the size a photo is sent at', () => {
  it('brings the longer edge down to 1568, whichever it is', () => {
    expect(resizeToSend(4032, 3024)).toEqual({ width: 1568 });
    expect(resizeToSend(3024, 4032)).toEqual({ height: 1568 });
    expect(resizeToSend(3000, 3000)).toEqual({ width: 1568 });
  });

  it('never scales a small one up', () => {
    expect(resizeToSend(1568, 900)).toBeNull();
    expect(resizeToSend(400, 300)).toBeNull();
  });
});

describe('a message as words alone', () => {
  it('says there were photos', () => {
    expect(spokenContent({ content: 'What is this?', images: [{}] })).toBe(`${imageStandIn(1)}\nWhat is this?`);
    expect(spokenContent({ content: '', images: [{}, {}] })).toBe(imageStandIn(2));
    expect(spokenContent({ content: 'Hello' })).toBe('Hello');
  });
});
