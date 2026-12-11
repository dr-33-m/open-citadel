import { describe, expect, it } from 'vitest';

import { listenInfo, listenPlansLine } from '@/features/audiobook/utils/listen-info';
import { bookPlayerMenu } from '@/features/audiobook/utils/player-menu';

describe('bookPlayerMenu', () => {
  it('reads along in a book, or in a post', () => {
    expect(bookPlayerMenu(false).map((r) => r.label)).toEqual(['Read Along in the Book', 'Stop Listening']);
    expect(bookPlayerMenu(true)[0].label).toBe('Read Along in the Post');
  });
});

describe('listenPlansLine', () => {
  it('says books or posts, as the thing listened to is', () => {
    expect(listenPlansLine(false)).toBe('Listening to books comes with every plan.');
    expect(listenPlansLine(true)).toBe('Listening to posts comes with every plan.');
  });
});

describe('the listening sheet', () => {
  it('keeps each point to a line, on either phone', () => {
    for (const platform of ['ios', 'android']) {
      for (const point of listenInfo(platform).points) expect(point.split(/\s+/).length, point).toBeLessThanOrEqual(14);
    }
  });

  it('keeps the line under the title short', () => {
    expect(listenInfo('android').line?.split(/\s+/).length).toBeLessThanOrEqual(10);
  });

  it('says where Highlight is only on an iPhone', () => {
    expect(listenInfo('ios').points.join(' ')).toMatch(/Highlight/);
    expect(listenInfo('android').points.join(' ')).not.toMatch(/Highlight/);
  });
});
