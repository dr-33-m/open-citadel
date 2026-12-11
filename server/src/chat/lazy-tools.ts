/**
 * Which of Samwell's tools go with every message, and which he asks for when
 * he needs them.
 *
 * All of them together were about 10,000 tokens on every message, more than
 * half of what a short question cost, and most messages use none. A tool
 * marked `lazy` is sent as a name and one line; `@tanstack/ai` adds a tool he
 * calls to get the rest, and reads the conversation to see what he already has.
 * https://tanstack.com/ai/latest/docs/tools/lazy-tool-discovery
 */
import type { LazyToolsConfig } from '@tanstack/ai';

/**
 * Looking things up: what an ordinary question about their reading needs, and
 * what a round trip to fetch first would slow down most.
 */
export const ALWAYS_LOADED_TOOLS: ReadonlySet<string> = new Set([
  'search_library',
  'get_book_details',
  'search_highlights',
  'search_thoughts',
  'search_reading',
  'search_journey',
  'get_compass_status',
  'web_search',
  'read_web_page',
]);

/** One line a tool in the list he picks from, so he picks the right one. */
export const LAZY_TOOLS_CONFIG: LazyToolsConfig = { includeDescription: 'first-sentence' };

/** The same tools, with all but the everyday ones left for him to ask for. */
export function loadOnDemand<T extends { name: string }>(tools: T[]): T[] {
  return tools.map((tool) => (ALWAYS_LOADED_TOOLS.has(tool.name) ? tool : { ...tool, lazy: true }));
}
