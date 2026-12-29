export type CloudModelCapability = 'text' | 'vision' | 'audio' | 'tools';

export interface CloudModelOption {
  id: string;
  label: string;
  provider: string;
  description: string;
  capabilities: CloudModelCapability[];
  /**
   * The model's context window in tokens, or null when it is not known yet.
   *
   * Filled from OpenRouter's own model metadata rather than hardcoded here —
   * providers widen these over time and the catalogue below would rot. The
   * values in the catalogue are a conservative floor used before the first
   * refresh lands, and on a device that has never reached the server.
   *
   * Null means "assume the floor": see `resolveContextTokens`.
   */
  contextTokens: number | null;
  /**
   * What OpenRouter charges for this model, per million tokens.
   *
   * Null until the first metadata refresh lands. The catalogue values below
   * are a seed for a fresh database, not a source of truth: prices change, and
   * a table of them written into application code is wrong the month after it
   * is written. `model-context.ts` pulls the live numbers on a timer, and a
   * usage record snapshots the two it was charged at so history stays honest
   * across a price change.
   */
  inputPricePerMillion: number | null;
  outputPricePerMillion: number | null;
  /**
   * What a cached input token costs, where the provider caches at all.
   *
   * Worth its own field rather than being folded into the input price.
   * Samwell re-sends a persona, a book grounding and thirty-three tool schemas
   * on every turn, and real traffic puts the median call at 95% cached, so
   * charging everything at the fresh rate would overstate a conversation by
   * about two and a half times.
   */
  cachedInputPricePerMillion: number | null;
}

/**
 * What to assume when a model's real window is unknown.
 *
 * Deliberately small. Every model in the catalogue is far larger than this, so
 * guessing low costs an unnecessary compaction on a very long chat, while
 * guessing high costs a failed request — and the failure is the one the reader
 * sees.
 */
export const FALLBACK_CONTEXT_TOKENS = 32_000;

export function resolveContextTokens(model: Pick<CloudModelOption, 'contextTokens'>): number {
  return model.contextTokens && model.contextTokens > 0
    ? model.contextTokens
    : FALLBACK_CONTEXT_TOKENS;
}

/**
 * Models the server knows the price of before it has heard from OpenRouter.
 *
 * Not a list anybody chooses from: the router picks each answer's model from
 * its own pool. These seed an empty database, name an answer until the first
 * refresh lands, and set the dearest rate an unpriced answer is charged at.
 */
export const CLOUD_MODEL_CATALOG: CloudModelOption[] = [
  {
    id: 'z-ai/glm-5.3-flash',
    label: 'GLM 5.3 Flash',
    provider: 'Z.ai',
    description: 'Fast, with a very large window for long conversations.',
    capabilities: ['text', 'vision', 'tools'],
    contextTokens: 1_310_720,
    inputPricePerMillion: 0.075,
    outputPricePerMillion: 0.25,
    cachedInputPricePerMillion: 0.015,
  },
  {
    id: 'openai/gpt-6-luna-pro',
    label: 'GPT-6 Luna Pro',
    provider: 'OpenAI',
    description: 'Quick and even-handed.',
    capabilities: ['text', 'vision', 'tools'],
    contextTokens: 1_050_000,
    inputPricePerMillion: 0.1,
    outputPricePerMillion: 0.5,
    cachedInputPricePerMillion: 0.01,
  },
  {
    id: 'anthropic/claude-haiku-5.5',
    label: 'Claude Haiku 5.5',
    provider: 'Anthropic',
    description: 'Quick and careful, and sure-footed with tools.',
    capabilities: ['text', 'vision', 'tools'],
    contextTokens: 1_000_000,
    inputPricePerMillion: 0.1,
    outputPricePerMillion: 0.5,
    cachedInputPricePerMillion: 0.01,
  },
  {
    id: 'anthropic/claude-sonnet-5.5',
    label: 'Claude Sonnet 5.5',
    provider: 'Anthropic',
    description: 'Careful literary reading and long-form argument.',
    capabilities: ['text', 'vision', 'tools'],
    contextTokens: 1_000_000,
    inputPricePerMillion: 2,
    outputPricePerMillion: 10,
    cachedInputPricePerMillion: 0.2,
  },
  {
    id: 'openai/gpt-6.1-sol',
    label: 'GPT-6.1 Sol',
    provider: 'OpenAI',
    description: 'Broad general reasoning with a very large window.',
    capabilities: ['text', 'vision', 'tools'],
    contextTokens: 1_050_000,
    inputPricePerMillion: 2,
    outputPricePerMillion: 10,
    cachedInputPricePerMillion: 0.1,
  },
  {
    id: 'deepseek/deepseek-v4-pro-0813',
    label: 'DeepSeek V4 Pro',
    provider: 'DeepSeek',
    description: 'Deep reasoning at a fraction of the tier price. Text only.',
    capabilities: ['text', 'tools'],
    contextTokens: 1_048_576,
    inputPricePerMillion: 0.57948,
    outputPricePerMillion: 1.73844,
    cachedInputPricePerMillion: 0.018438,
  },
  {
    id: 'anthropic/claude-opus-5.5',
    label: 'Claude Opus 5.5',
    provider: 'Anthropic',
    description: 'The deepest reading, and the dearest.',
    capabilities: ['text', 'vision', 'tools'],
    contextTokens: 1_000_000,
    inputPricePerMillion: 4,
    outputPricePerMillion: 20,
    cachedInputPricePerMillion: 0.2,
  },
  {
    id: 'x-ai/grok-4.7',
    label: 'Grok 4.7',
    provider: 'xAI',
    description: 'Frontier reasoning, and the cheapest of this tier.',
    capabilities: ['text', 'vision', 'tools'],
    contextTokens: 500_000,
    inputPricePerMillion: 2,
    outputPricePerMillion: 6,
    cachedInputPricePerMillion: 0.5,
  },
  {
    id: 'moonshotai/kimi-k3',
    label: 'Kimi K3',
    provider: 'Moonshot AI',
    description: 'Frontier reasoning over very long context.',
    capabilities: ['text', 'vision', 'tools'],
    contextTokens: 1_048_576,
    inputPricePerMillion: 3,
    outputPricePerMillion: 15,
    cachedInputPricePerMillion: 0.3,
  },
];

/**
 * What every cloud chat turn asks for: OpenRouter's Auto Router, which picks a
 * model, and how hard it should think, for every request.
 */
export const ROUTER_MODEL = 'openrouter/auto';

/** The custom stream event naming the brain that answered a turn. */
export const SAMWELL_BRAIN_EVENT = 'samwell-brain';

/** Its value: the model OpenRouter served, and what to call it. */
export interface SamwellBrain {
  modelId: string;
  label: string;
}

/** The brain in an event's value, or null if it is not one. */
export function readSamwellBrain(value: unknown): SamwellBrain | null {
  const { modelId, label } = (value ?? {}) as Partial<Record<keyof SamwellBrain, unknown>>;
  return typeof modelId === 'string' && typeof label === 'string' && label ? { modelId, label } : null;
}
