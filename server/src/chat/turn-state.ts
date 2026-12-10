/**
 * What the chat route remembers about a turn between its requests.
 */
import { sweepTurnSpends, type TurnSpendStore } from '../credit-turn.js';
import { TOOL_LOOP_WINDOW_MS, sweepTurns, type TurnStore } from '../tool-loop.js';

/**
 * Where each open turn's continuation count lives.
 *
 * In memory, and single-process by assumption - the Dockerfile runs one node
 * process, and the failure mode if that ever stops being true is lenient: a
 * turn whose continuations land on two instances is counted twice as two
 * shorter turns and gets more rope, not less. The hard stop on spend is the
 * credit balance; this is the guard that keeps an ordinary turn from ever
 * reaching it.
 */
export const openTurns: TurnStore = new Map();

/**
 * What each open turn has actually spent, in credits.
 *
 * The ledger records every credit; this is the in-memory running total that
 * makes "how much has THIS message cost so far" a lookup instead of a
 * ledger query in front of every continuation. Same assumptions as
 * `openTurns` - single process, lenient if that ever stops being true, and
 * the balance itself remains the hard stop.
 */
export const turnCredits: TurnSpendStore = new Map();

const turnSweeper = setInterval(() => {
  const nowMs = Date.now();
  sweepTurns(openTurns, nowMs);
  sweepTurnSpends(turnCredits, nowMs);
}, TOOL_LOOP_WINDOW_MS);
turnSweeper.unref?.();
