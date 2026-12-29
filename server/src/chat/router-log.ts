/**
 * One log line for every request the router answers: who served it, what else
 * was considered, why, and what it cost. It is how switches between brains,
 * and what they cost, get counted.
 *
 * OpenRouter sends this only when asked, with a header, on the last event of
 * the stream. The adapter does not pass it on, so it is read off the response
 * as it goes by. Nothing here ever logs what was said.
 */

import { withCostTier } from './cost-tier.js';
import type { SpendWatch } from './spend.js';

type RouterStage = {
  resolved_models?: unknown;
  candidates?: { model?: unknown; effort?: unknown }[];
  reason?: unknown;
};

type StreamEvent = {
  model?: unknown;
  usage?: { cost?: unknown; prompt_tokens?: unknown; prompt_tokens_details?: { cached_tokens?: unknown } };
  openrouter_metadata?: { attempt?: unknown; pipeline?: { data?: RouterStage }[] };
};

const REASON_LIMIT = 200;

/** The line for one stream event, or null if it carries no routing metadata. */
export function routerLogLine(data: string, label: string): string | null {
  if (!data.includes('"openrouter_metadata"')) return null;
  let event: StreamEvent;
  try {
    event = JSON.parse(data) as StreamEvent;
  } catch {
    return null;
  }
  const meta = event.openrouter_metadata;
  if (!meta) return null;
  const stage = meta.pipeline?.find((step) => step.data?.resolved_models)?.data;
  const candidates = stage?.candidates?.map((c) => `${String(c.model)}:${String(c.effort)}`).join(',');
  return [
    `[Router] ${label}`,
    `served=${String(event.model)}`,
    `cost=${String(event.usage?.cost ?? '?')}`,
    `prompt=${String(event.usage?.prompt_tokens ?? '?')}`,
    `cached=${String(event.usage?.prompt_tokens_details?.cached_tokens ?? '?')}`,
    `attempt=${String(meta.attempt ?? '?')}`,
    `reason=${JSON.stringify(String(stage?.reason ?? '').slice(0, REASON_LIMIT))}`,
    `candidates=${candidates || '-'}`,
  ].join(' ');
}

/** Passes an event stream through untouched, logging the metadata in it and noting what it spends. */
function tap(label: string, log: (line: string) => void, watch: SpendWatch | null): TransformStream<Uint8Array, Uint8Array> {
  const decoder = new TextDecoder();
  let partial = '';
  return new TransformStream({
    transform(bytes, controller) {
      controller.enqueue(bytes);
      const lines = (partial + decoder.decode(bytes, { stream: true })).split('\n');
      partial = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        watch?.see(data);
        const out = routerLogLine(data, label);
        if (out) log(out);
      }
    },
  });
}

/**
 * The adapter's HTTP client: asks for router metadata, and logs it. With a
 * `costTier`, tells the router how much to spend (`cost-tier.ts`).
 */
export function routerHttpClient(
  label: string,
  costTier: string | null = null,
  watch: SpendWatch | null = null,
  log: (line: string) => void = console.log,
) {
  return {
    async request(original: Request): Promise<Response> {
      const request = await withCostTier(original, costTier);
      request.headers.set('X-OpenRouter-Metadata', 'enabled');
      const response = await fetch(request);
      if (!response.ok || !response.body) return response;
      if (!response.headers.get('content-type')?.includes('text/event-stream')) return response;
      watch?.open(response.headers.get('x-generation-id'));
      return new Response(response.body.pipeThrough(tap(label, log, watch)), response);
    },
  };
}
