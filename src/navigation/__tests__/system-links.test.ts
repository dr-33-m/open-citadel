import { describe, expect, it } from 'vitest';

import { widgetPageOf } from '../system-links';

describe('widgetPageOf', () => {
  it('reads the page from every form a widget link arrives in', () => {
    expect(widgetPageOf('opencitadel:///widget/samwell')).toBe('samwell');
    expect(widgetPageOf('opencitadel://widget/compass')).toBe('compass');
    expect(widgetPageOf('exp+open-citadel://widget/compass?x=1')).toBe('compass');
    expect(widgetPageOf('/widget/samwell')).toBe('samwell');
    expect(widgetPageOf('widget/samwell')).toBe('samwell');
  });

  it('ignores other links and unknown pages', () => {
    expect(widgetPageOf('opencitadel:///reader/abc')).toBeNull();
    expect(widgetPageOf('opencitadel:///widget/elsewhere')).toBeNull();
    expect(widgetPageOf('opencitadel:///reader/widget/samwell')).toBeNull();
    expect(widgetPageOf(null)).toBeNull();
  });
});
