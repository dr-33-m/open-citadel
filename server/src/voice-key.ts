/**
 * The OpenRouter key that speech is made with.
 *
 * Chat runs under a guardrail that keeps every provider to zero retention.
 * Google's Gemini voices have no such endpoint (only one that keeps text for
 * abuse review), so voices take a key of their own, which the guardrail is not
 * assigned to. OpenRouter lets a guardrail only tighten the account's privacy
 * settings, never loosen them, so the split has to be made here, by key.
 *
 * `OPENROUTER_VOICE_API_KEY` is optional: without it voices use
 * `OPENROUTER_API_KEY` as before, and nothing about them changes.
 */
export function voiceApiKey(env: Record<string, string | undefined> = process.env): string | undefined {
  return env.OPENROUTER_VOICE_API_KEY?.trim() || env.OPENROUTER_API_KEY || undefined;
}
