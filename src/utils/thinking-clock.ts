/**
 * How long Samwell thought, for the line under his reply.
 *
 * Counted from his first thought to his first word. A card asking the reader's
 * go-ahead can stand open in between, and that wait is theirs, not his: a
 * reply said "Thought for 1m 38s" when nearly all of it was the card waiting.
 */
export function createThinkingClock(now: () => number = Date.now) {
  let startedAt: number | null = null;
  let waitingSince: number | null = null;
  let waited = 0;

  return {
    /** His first thought. Later ones change nothing. */
    start(): void {
      startedAt ??= now();
    },

    /** Runs `ask`, leaving the time it takes out of the count. */
    async whileWaiting<T>(ask: () => Promise<T>): Promise<T> {
      // Before his first thought there is nothing to leave it out of.
      if (startedAt !== null) waitingSince = now();
      try {
        return await ask();
      } finally {
        if (waitingSince !== null) waited += now() - waitingSince;
        waitingSince = null;
      }
    },

    /** Whole seconds, at least one. Null if he never thought. */
    seconds(): number | null {
      if (startedAt === null) return null;
      const until = waitingSince ?? now();
      return Math.max(1, Math.round((until - startedAt - waited) / 1000));
    },
  };
}
