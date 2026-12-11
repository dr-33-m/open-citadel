/**
 * What the chat route remembers about a turn between its requests.
 */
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

const turnSweeper = setInterval(() => {
  sweepTurns(openTurns, Date.now());
}, TOOL_LOOP_WINDOW_MS);
turnSweeper.unref?.();
