import { describe, expect, it } from 'vitest';

import { READ_DAY_FULL, READ_DAY_MIN } from '@/services/reading-day';

import { readingRun, runCaption, totalsByDay } from '../reading-run';

const READ = READ_DAY_FULL;
const TODAY = '2026-12-23'; // a Wednesday

describe('readingRun', () => {
  it('counts back from today when today has been read', () => {
    const r = readingRun({ '2026-12-23': READ, '2026-12-22': READ, '2026-12-21': READ }, TODAY);
    expect(r.run).toBe(3);
    expect(r.readToday).toBe(true);
  });

  it('keeps the run alive while today is still open', () => {
    const r = readingRun({ '2026-12-22': READ, '2026-12-21': READ }, TODAY);
    expect(r.run).toBe(2);
    expect(r.readToday).toBe(false);
  });

  it('breaks on a missed day', () => {
    const r = readingRun({ '2026-12-23': READ, '2026-12-21': READ }, TODAY);
    expect(r.run).toBe(1);
  });

  it('does not count a day under the reading threshold', () => {
    const r = readingRun({ '2026-12-22': READ_DAY_MIN / 2 }, TODAY);
    expect(r.run).toBe(0);
  });

  it('crosses a month and a year boundary', () => {
    const r = readingRun({ '2027-01-01': READ, '2026-12-31': READ, '2026-12-30': READ }, '2027-01-01');
    expect(r.run).toBe(3);
  });

  it('draws the seven days ending today, oldest first', () => {
    const r = readingRun({ '2026-12-23': READ, '2026-12-17': READ }, TODAY);
    expect(r.week.map((d) => d.initial).join('')).toBe('TFSSMTW');
    expect(r.week[0].state).toBe('read');
    expect(r.week[1].state).toBe('missed');
    expect(r.week[6].state).toBe('read');
  });

  it('marks an unread today as open, not missed', () => {
    expect(readingRun({}, TODAY).week[6].state).toBe('today');
  });

  it('shades a light read day fainter than a full one', () => {
    const r = readingRun({ '2026-12-23': READ_DAY_MIN, '2026-12-22': READ }, TODAY);
    expect(r.week[6].strength).toBeLessThan(r.week[5].strength);
    expect(r.week[5].strength).toBe(1);
  });
});

describe('totalsByDay', () => {
  it('adds up every book read on a day', () => {
    expect(
      totalsByDay([
        { day: TODAY, progressDelta: 0.01 },
        { day: TODAY, progressDelta: 0.02 },
        { day: '2026-12-22', progressDelta: 0.005 },
      ]),
    ).toEqual({ [TODAY]: 0.03, '2026-12-22': 0.005 });
  });
});

describe('runCaption', () => {
  it('invites a start when there is no run', () => {
    expect(runCaption(0)).toBe('Start a run today');
  });

  it('agrees in number', () => {
    expect(runCaption(1)).toBe('day in a row');
    expect(runCaption(12)).toBe('days in a row');
  });
});
