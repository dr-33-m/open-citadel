/**
 * A reader's connectors as tools in one turn. Appended to the rest in
 * `chat/tools.ts`.
 */
import type { StreamChunk } from '@tanstack/ai';
import { CONNECTORS, connectorToolDefinition, type ConnectorId, type ConnectorSpec, type ConnectorTool } from 'samwell-shared';

import { Refused, confirmChannel } from './buffer-channel.js';
import { connectorProblem, connectorResult, type ConnectorOutput } from './results.js';
import { createConnectorSession, type ConnectorSession } from './session.js';
import type { ConnectorStore } from './store.js';

function runTool(session: ConnectorSession, connector: ConnectorSpec, tool: ConnectorTool) {
  const { id, label } = connector;
  return async (input: unknown, context?: { abortSignal?: AbortSignal }): Promise<ConnectorOutput> => {
    // Only what our schema names goes out: what the reader approved, or less.
    const parsed = tool.inputSchema.safeParse(input);
    if (!parsed.success) return connectorProblem(label, `Those were not the right arguments: ${parsed.error.message}`);
    const signal = context?.abortSignal;
    try {
      const args =
        id === 'buffer' && tool.name === 'create_post'
          ? await confirmChannel(session, parsed.data, signal)
          : parsed.data;
      return connectorResult(label, await session.call(id, tool.name, args, signal));
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error instanceof Refused) return connectorProblem(label, error.message);
      if (session.needsReconnect(id)) {
        return connectorProblem(
          label,
          `${label} is no longer letting you in. Tell the user to open Settings, then Connectors, and connect ${label} again.`,
        );
      }
      // The error's name only: its message can quote what the provider sent.
      console.warn(`[Connectors] ${id} ${tool.name} failed: ${error instanceof Error ? error.name : 'unknown'}`);
      return connectorProblem(
        label,
        tool.writes
          ? `${label} did not answer, so it is not known whether that went through. Tell the user to check ${label} before trying again.`
          : `${label} could not be reached just now. Tell the user, and carry on without it.`,
      );
    }
  };
}

export function connectorToolsFor(store: ConnectorStore, accountId: string, connectors: readonly ConnectorId[]) {
  const session = createConnectorSession(store, accountId);

  return {
    tools: connectors.flatMap((connectorId) =>
      CONNECTORS[connectorId].tools.map((tool) =>
        connectorToolDefinition(connectorId, tool).server(runTool(session, CONNECTORS[connectorId], tool)),
      ),
    ),
    /**
     * The run's stream, closing the connections once it is over, however it
     * ends: finished, failed, or the reader gone.
     */
    async *closing(stream: AsyncIterable<StreamChunk>): AsyncIterable<StreamChunk> {
      try {
        yield* stream;
      } finally {
        await session.close();
      }
    },
  };
}
