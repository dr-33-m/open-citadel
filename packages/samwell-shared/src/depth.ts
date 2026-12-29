/**
 * How hard Samwell thinks: the one choice a reader makes about which brains
 * answer.
 *
 * Everyday is quick and capable and makes neurons last. Deep is more careful
 * on hard problems, numbers and big questions, and uses about three times the
 * neurons, more on the hard ones. Measured on the 1.7.0 preview, on questions
 * from a hello to a twelve-coin puzzle: Deep got the puzzle right where
 * Everyday slipped in half the cases, and cost three to six times as much.
 *
 * Each is a setting of OpenRouter's own router (`cost_tier`), which still
 * picks from the whole range of models. Nothing here names a model.
 */
export const DEPTHS = ['everyday', 'deep'] as const;
export type Depth = (typeof DEPTHS)[number];

/** What the app sends with every chat request. */
export const DEPTH_PROP = 'depth';

/** The router setting each depth is sent on. */
export const DEPTH_COST_TIER = { everyday: 'low', deep: 'high' } as const satisfies Record<Depth, string>;

/** About how much more a Deep message costs than an Everyday one. */
export const DEEP_COST_FACTOR = 3;

/** Whatever was sent, as a depth. Anything unrecognised is Everyday. */
export function readDepth(forwardedProps: unknown): Depth {
  const raw =
    forwardedProps && typeof forwardedProps === 'object' ? (forwardedProps as Record<string, unknown>)[DEPTH_PROP] : null;
  return raw === 'deep' ? 'deep' : 'everyday';
}
