/**
 * The turns this process is running now.
 *
 * A hold left on a turn that never settled is let go after a while
 * (`sweepStaleReservations`), and a turn has no time limit: he may search, read
 * and think for as long as it takes. One swept while it was still going could no
 * longer be charged when it ended, so the sweep asks here first.
 */
const running = new Set<string>();

export const turnRunning = (usageEventId: string): boolean => running.has(usageEventId);

export function markTurnRunning(usageEventId: string): void {
  running.add(usageEventId);
}

export function markTurnOver(usageEventId: string): void {
  running.delete(usageEventId);
}
