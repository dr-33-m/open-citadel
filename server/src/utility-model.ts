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
 * The configured model, unless it is known not to call tools: it also answers
 * chat turns the router could not, and every chat request carries tools.
 */
export function pickUtilityModel(
  configured: string | null | undefined,
  known: Pick<CloudModelOption, 'id' | 'capabilities'>[],
): string {
  if (!configured) return DEFAULT_UTILITY_MODEL_ID;
  const row = known.find((model) => model.id === configured);
  if (row && !row.capabilities.includes('tools')) {
    console.warn(`[Samwell Cloud] ${configured} cannot call tools; using ${DEFAULT_UTILITY_MODEL_ID} instead.`);
    return DEFAULT_UTILITY_MODEL_ID;
  }
  return configured;
}
