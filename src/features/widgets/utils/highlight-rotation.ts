/**
 * Which highlight A line you kept shows, and when it changes.
 *
 * The widget is handed a day's worth of turns at once, a new line every few
 * hours, so it keeps turning up old highlights while the app stays shut. The
 * order is shuffled by the day, so the same line is not always the one that
 * greets the morning, and is stable within a day, so pushing again (every
 * time the app is left) does not reshuffle what is already on screen.
 */

/** Hours a line stays up. */
export const TURN_HOURS = 3;
/** Turns handed over per push: a day. */
const TURNS = 24 / TURN_HOURS;

/** A small stable hash, enough to shuffle by. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * The turns from `now` to a day ahead: the first at `now`, the rest at each
 * `TURN_HOURS` boundary of the local clock. Each carries the highlight for
 * its slot. Empty with no highlights.
 */
export function highlightTurns<T extends { id: string }>(items: readonly T[], now: Date): { date: Date; item: T }[] {
  if (items.length === 0) return [];
  const turns: { date: Date; item: T }[] = [];
  const slotStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(now.getHours() / TURN_HOURS) * TURN_HOURS);

  for (let k = 0; k < TURNS; k += 1) {
    const start = new Date(slotStart.getTime());
    start.setHours(slotStart.getHours() + k * TURN_HOURS);
    const day = `${start.getFullYear()}-${start.getMonth()}-${start.getDate()}`;
    const order = [...items].sort((a, b) => hash(`${day}:${a.id}`) - hash(`${day}:${b.id}`));
    const slot = Math.floor(start.getHours() / TURN_HOURS);
    turns.push({ date: k === 0 ? now : start, item: order[slot % order.length] });
  }
  return turns;
}
