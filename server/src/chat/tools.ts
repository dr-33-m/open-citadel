/**
 * Every tool a turn is offered, assembled in one place.
 *
 * Two kinds. The device's tools go as definitions only: the app runs them,
 * and a run ends at the call. Server tools carry their own `execute` and
 * TanStack runs them here, inside the response. A new server tool is added to
 * this list and nowhere else.
 *
 * The reader's connectors are server tools too, only the ones they connected
 * and switched on (`connectors/for-turn.ts`).
 */
import { DISCOVERY_TOOL_NAMES, onboardingClientToolDefinitions, type ConnectorId } from 'samwell-shared';

import { connectorStore } from '../connectors/default-store.js';
import { connectorToolsFor } from '../connectors/tools.js';
import { clientToolDefinitionsFor, offeredClientTools, offersAny } from '../offered-tools.js';
import { createReadWebPageTool } from '../web-page.js';
import { pageKey, readablePageUrl } from '../web-page-text.js';
import { createWebSearchTool } from '../web-search.js';
import { loadOnDemand } from './lazy-tools.js';
import type { SamwellMode } from './request.js';

export function assembleTools({
  mode,
  onboardingFeeds,
  declaredTools,
  accountId,
  connectors,
}: {
  mode: SamwellMode;
  onboardingFeeds: boolean;
  /** The tools the app said it can run. See `offered-tools.ts`. */
  declaredTools: unknown;
  accountId: string;
  connectors: readonly ConnectorId[];
}) {
  /*
   * Web search, for reading and Compass. Built per request so what a search
   * costs lands on this request's bill: the tool reports it, and the settle
   * adds it to the tokens.
   */
  let searchCostUsd = 0;
  // The pages those searches returned: the only ones `read_web_page` may read.
  const searchedPages = new Set<string>();
  const webSearch = createWebSearchTool(
    (usd) => {
      searchCostUsd += usd;
    },
    (urls) => {
      for (const raw of urls) {
        const url = readablePageUrl(raw);
        if (url) searchedPages.add(pageKey(url));
      }
    },
  );
  // Reading a page is part of vetting a source, so it goes to the builds that
  // were told how to vet one.
  const vets = offersAny(declaredTools, DISCOVERY_TOOL_NAMES);
  const webTools = vets ? [webSearch, createReadWebPageTool(searchedPages)] : [webSearch];

  // The introduction has the device's tools for setting up, and no web.
  const searchesWeb = mode !== 'onboarding';
  const connected = connectorToolsFor(connectorStore, accountId, connectors);

  return {
    tools:
      // The introduction has a handful of tools and uses them all. Everywhere
      // else the rarer ones are loaded as he needs them (`lazy-tools.ts`).
      mode === 'onboarding'
        ? onboardingClientToolDefinitions({ feeds: onboardingFeeds })
        : [
            ...loadOnDemand([...offeredClientTools(clientToolDefinitionsFor(mode), declaredTools), ...webTools]),
            ...connected.tools,
          ],
    /*
     * Model calls INSIDE one server-side loop. Every tool but the web ones
     * runs on the device and ends the run at its call; those TanStack runs
     * here and then asks the model again. Five is four searches and an
     * answer. Only a turn that may vet a source goes further, since searches
     * and page reads share the count: running out mid-check leaves no answer
     * at all. What bounds a turn across requests is `tool-loop.ts`.
     *
     * One more to ask what a tool takes before using it, and connectors add
     * two: asking about theirs, and using it.
     */
    maxSteps: (vets ? 8 : 5) + 1 + (connectors.length > 0 ? 2 : 0),
    /** The run's stream, closing any connection a connector opened. */
    closing: connected.closing,
    searchesWeb,
    /** Dollars spent outside the model's own tokens so far. */
    extraCostUsd: () => searchCostUsd,
  };
}
