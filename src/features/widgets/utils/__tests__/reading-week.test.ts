import { describe, expect, it } from 'vitest';

import { READ_DAY_FULL, READ_DAY_MIN } from '@/services/reading-day';

import { readingWeek, totalsByDay } from '../reading-week';

const READ = READ_DAY_FULL;
const TODAY = '2026-12-23';

describe('readingWeek', () => {
  it('counts the read days among the seven ending today', () => {
    const r = readingWeek({ '2026-12-23': READ, '2026-12-21': READ, '2026-12-17': READ }, TODAY);
    expect(r.count).toBe(3);
    expect(r.week).toEqual(['read', 'missed', 'missed', 'missed', 'read', 'missed', 'today-read']);
  });

  it('leaves today open rather than missed until it is read', () => {
    const r = readingWeek({ '2026-12-22': READ }, TODAY);
    expect(r.count).toBe(1);
    expect(r.week[6]).toBe('today-open');
    expect(r.week[5]).toBe('read');
  });

  it('ignores days outside the seven', () => {
    const r = readingWeek({ '2026-12-16': READ, '2026-12-24': READ }, TODAY);
    expect(r.count).toBe(0);
  });

  it('does not count a day under the reading threshold', () => {
    expect(readingWeek({ '2026-12-23': READ_DAY_MIN / 2 }, TODAY).count).toBe(0);
  });

  it('crosses a month and a year boundary', () => {
    const r = readingWeek({ '2027-01-01': READ, '2026-12-31': READ, '2026-12-26': READ }, '2027-01-01');
    expect(r.count).toBe(3);
    expect(r.week[0]).toBe('read');
  });

  it('draws a whole week of reading', () => {
    const totals: Record<string, number> = {};
    for (let d = 17; d <= 23; d += 1) totals[`2026-12-${d}`] = READ;
    expect(readingWeek(totals, TODAY).count).toBe(7);
  });
});

describe('totalsByDay', () => {
  it('sums several books read on one day', () => {
    expect(
      totalsByDay([
        { day: '2026-12-23', progressDelta: 0.01 },
        { day: '2026-12-23', progressDelta: 0.02 },
        { day: '2026-12-22', progressDelta: 0.04 },
      ]),
    ).toEqual({ '2026-12-23': 0.03, '2026-12-22': 0.04 });
  });
});
