import type { Measurement, Schedule } from 'samwell-shared';
import { describe, expect, it } from 'vitest';

import type { LogView, TrackableView } from '@/services/occurrences';

import { compassToday, goalSegments } from '../compass-today';

const TZ = 'Africa/Harare';
const TODAY = '2026-12-23'; // a Wednesday
const DAILY: Schedule = { type: 'DAILY', timezone: TZ };

function habit(id: string, over: Partial<TrackableView> = {}): TrackableView {
  return {
    id,
    goalId: 'g',
    title: id,
    description: null,
    timeOfDay: null,
    startDate: '2026-12-01',
    endDate: '2027-03-01',
    status: 'ACTIVE',
    schedule: DAILY,
    measurement: { type: 'COMPLETION' },
    pauses: [],
    ...over,
  };
}

function log(trackableId: string, date: string, completed: number | null, value: number | null = null): LogView {
  return { id: `${trackableId}:${date}`, trackableId, date, completed, value, note: null };
}

const logs = (...entries: LogView[]) => {
  const map = new Map<string, LogView[]>();
  for (const entry of entries) map.set(entry.trackableId, [...(map.get(entry.trackableId) ?? []), entry]);
  return map;
};

describe('compassToday', () => {
  it('keeps answered habits on the list and counts the done ones', () => {
    const r = compassToday([habit('a'), habit('b')], logs(log('a', TODAY, 1)), TODAY);
    expect(r.total).toBe(2);
    expect(r.done).toBe(1);
    expect(r.rows.find((row) => row.id === 'a')?.mark).toEqual({ kind: 'check', done: true });
  });

  it('orders timed habits by clock, untimed last', () => {
    const r = compassToday(
      [habit('late', { timeOfDay: '21:30' }), habit('none'), habit('early', { timeOfDay: '07:30' })],
      new Map(),
      TODAY,
    );
    expect(r.rows.map((row) => row.id)).toEqual(['early', 'late', 'none']);
  });

  it('leaves out a habit not scheduled today', () => {
    const fridays: Schedule = { type: 'WEEKLY_DAYS', daysOfWeek: [5], timezone: TZ };
    expect(compassToday([habit('a', { schedule: fridays })], new Map(), TODAY).total).toBe(0);
  });

  it('leaves out paused, ended and inactive habits', () => {
    const r = compassToday(
      [
        habit('paused', { pauses: [{ startDate: '2026-12-20', endDate: null }] }),
        habit('ended', { endDate: '2026-12-22' }),
        habit('done', { status: 'COMPLETED' }),
      ],
      new Map(),
      TODAY,
    );
    expect(r.total).toBe(0);
  });

  it('drops a weekly target already met this week, unless logged today', () => {
    const twice: Schedule = { type: 'WEEKLY_TARGET', target: 2, timezone: TZ };
    const met = logs(log('a', '2026-12-21', 1), log('a', '2026-12-22', 1));
    expect(compassToday([habit('a', { schedule: twice })], met, TODAY).total).toBe(0);

    const today = logs(log('a', '2026-12-21', 1), log('a', TODAY, 1));
    expect(compassToday([habit('a', { schedule: twice })], today, TODAY).rows[0]?.done).toBe(true);
  });

  it('shows a quantity as what was logged of the target', () => {
    const pages: Measurement = { type: 'QUANTITY', target: 30, unit: 'pages' };
    const r = compassToday([habit('read', { measurement: pages })], logs(log('read', TODAY, null, 12)), TODAY);
    expect(r.rows[0]).toMatchObject({ done: false, mark: { kind: 'count', text: '12 / 30 pages' } });
    expect(compassToday([habit('read', { measurement: pages })], new Map(), TODAY).rows[0]?.mark).toEqual({
      kind: 'count',
      text: '0 / 30 pages',
    });
  });

  it('shows a rating as boxes, capped at ten', () => {
    const rating: Measurement = { type: 'RATING', min: 1, max: 5 };
    const r = compassToday([habit('focus', { measurement: rating })], logs(log('focus', TODAY, null, 4)), TODAY);
    expect(r.rows[0]).toMatchObject({ done: true, mark: { kind: 'rating', value: 4, max: 5 } });
    const wide: Measurement = { type: 'RATING', min: 0, max: 100 };
    expect(compassToday([habit('x', { measurement: wide })], new Map(), TODAY).rows[0]?.mark).toMatchObject({ max: 10 });
  });

  it('does not count an explicit miss as done', () => {
    const r = compassToday([habit('a')], logs(log('a', TODAY, 0)), TODAY);
    expect(r).toMatchObject({ total: 1, done: 0 });
  });
});

describe('goalSegments', () => {
  it('draws one square per unit up to twenty', () => {
    expect(goalSegments(7, 20)).toEqual({ total: 20, filled: 7 });
    expect(goalSegments(2, 5)).toEqual({ total: 5, filled: 2 });
  });

  it('scales a large target down to twenty', () => {
    expect(goalSegments(2000, 4000)).toEqual({ total: 20, filled: 10 });
  });

  it('never overfills or goes below zero', () => {
    expect(goalSegments(30, 20).filled).toBe(20);
    expect(goalSegments(-1, 20).filled).toBe(0);
    expect(goalSegments(1, 0)).toEqual({ total: 0, filled: 0 });
  });
});
