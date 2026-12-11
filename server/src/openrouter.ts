/**
 * What every OpenRouter request asks of the routing layer.
 *
 * ## Zero data retention, per request
 *
 * `zdr` restricts a request to provider endpoints that do not store prompts
 * or completions, and OpenRouter refuses the request rather than falling back
 * to one that does. It is set here, on every call, instead of being left to
 * the account's privacy settings: the promise the app makes about a reader's
 * conversations should live in the repository, where it is reviewable and
 * cannot be turned off by a toggle on a website a year from now.
 *
 * The per-request flag ORs with the account and guardrail settings, so this
 * can only ever tighten what those allow, never loosen it.
 *
 * ## What it needs besides this
 *
 * Without the OpenRouter account's own privacy setting at "ZDR only", `zdr`
 * also admits endpoints that keep prompts for safety review. That setting is
 * the owner's, on openrouter.ai.
 *
 * On a routed turn it narrows the router's pool to models with such an
 * endpoint. A model named outright (the server's own, or the introduction's)
 * has to have one, or its calls fail:
 *
 *     curl -s https://openrouter.ai/api/v1/endpoints/zdr \
 *       | grep '"model_id": "<the model>"'
 *
 * Implicit prompt caching is still allowed through: OpenRouter does not count
 * a provider's in-memory cache as retention, and neither do we.
 */
export const PROVIDER_PREFERENCES = { zdr: true } as const;

/**
 * The onboarding prompt, marked for Anthropic's prompt cache.
 *
 * Anthropic caches only up to a breakpoint the request names; OpenAI caches
 * a stable prefix on its own, which is why this was never needed while an
 * OpenAI model ran onboarding. The script, the guide and the tool schemas
 * are the same on every turn of it (the tools sit ahead of the system
 * prompt in Anthropic's order, so the breakpoint covers them too), and
 * reading them back from the cache costs a tenth of sending them again.
 *
 * For the free introduction, which names one model outright. A routed chat
 * turn asks for caching with the top-level `cacheControl` instead (see
 * `chat/model-request.ts`).
 */
export function cachedOnboardingPrompt(prompt: string, modelId: string) {
  return modelId.startsWith('anthropic/')
    ? { content: prompt, metadata: { cache_control: { type: 'ephemeral' as const } } }
    : prompt;
}
