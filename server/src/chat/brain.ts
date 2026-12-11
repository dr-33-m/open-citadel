/**
 * Naming the brain that answered.
 */
import type { StreamChunk } from '@tanstack/ai';
import { SAMWELL_BRAIN_EVENT, type SamwellBrain } from 'samwell-shared';

import { ROUTER_MODEL } from './model-request.js';

/**
 * The model that served a finished run, or null if the run never said: the
 * router's own name is what was asked for, not who answered.
 *
 * Read off the finish chunk's TanStack metadata, which is where `chat()` puts
 * it. With several steps in one run it is the last one's.
 */
export function servedModelId(finish: StreamChunk): string | null {
  const { model, metadata } = finish as { model?: unknown; metadata?: { tanstack?: { model?: unknown } } };
  const served = metadata?.tanstack?.model ?? model;
  return typeof served === 'string' && served && served !== ROUTER_MODEL ? served : null;
}

/** The chunk the app draws "with Claude Sonnet 5.5" from. */
export function brainChunk(brain: SamwellBrain, threadId: string, runId: string): StreamChunk {
  return {
    type: 'CUSTOM',
    name: SAMWELL_BRAIN_EVENT,
    value: brain,
    threadId,
    runId,
    timestamp: Date.now(),
  } as StreamChunk;
}
