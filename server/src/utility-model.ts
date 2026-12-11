/**
 * Which model the server runs its own jobs on.
 */
import type { CloudModelOption } from 'samwell-shared';

/**
 * Cheap, a window of over a million tokens, calls tools, reads images, and
 * has many zero data retention endpoints.
 */
export const DEFAULT_UTILITY_MODEL_ID = 'z-ai/glm-5.3-flash';

/**
 * What any model here has to do, because it also answers chat turns the router
 * could not: every chat request carries tools, and may carry an image.
 */
const NEEDED = ['tools', 'vision'] as const;

/** The configured model, unless it is known to lack one of those. */
export function pickUtilityModel(
  configured: string | null | undefined,
  known: Pick<CloudModelOption, 'id' | 'capabilities'>[],
): string {
  if (!configured) return DEFAULT_UTILITY_MODEL_ID;
  const row = known.find((model) => model.id === configured);
  const missing = row ? NEEDED.filter((capability) => !row.capabilities.includes(capability)) : [];
  if (missing.length > 0) {
    console.warn(
      `[Samwell Cloud] ${configured} lacks ${missing.join(' and ')}; using ${DEFAULT_UTILITY_MODEL_ID} instead.`,
    );
    return DEFAULT_UTILITY_MODEL_ID;
  }
  return configured;
}
