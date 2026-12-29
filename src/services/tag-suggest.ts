import { eq } from 'drizzle-orm';
import {
  normalizeTags,
  SUGGEST_TAGS_LOCAL_FORMAT,
  SUGGEST_TAGS_PROMPT,
  SuggestTagsResponseSchema,
} from 'samwell-shared';

import { db } from '@/db/client';
import { goals } from '@/db/schema';
import { isCloudBarred } from '@/services/blogs/cloud-permission';
import { cloudJsonHeaders } from '@/services/cloud-identity';
import { isEngineLoaded } from '@/services/device-llm/engine';
import { oneShot, oneShotBudgetChars } from '@/services/device-llm/one-shot';
import { useSettingsStore } from '@/stores/settings';
import { splitThinking } from '@/utils/think-stream';

/**
 * AI tag suggestions for a saved passage. Works on both Samwell paths: cloud
 * calls the metered /tags/suggest endpoint; offline runs a one-shot prompt on
 * the loaded local model, in a conversation of its own.
 */

export type SuggestTagsInput = {
  /** What the passage is from: a post its publisher keeps from the cloud is not sent there. */
  bookId?: string;
  text: string;
  note?: string;
  surrounding?: string;
  bookTitle?: string;
  author?: string;
  existingTags: string[];
};

/**
 * The text a highlight was lifted from, as Suggest tags reads it: its stored
 * `{ before, after }` joined, or nothing when it has none or it will not read.
 */
export function highlightSurrounding(context: string | null | undefined): string | undefined {
  if (!context) return undefined;
  try {
    const { before, after } = JSON.parse(context) as { before?: string; after?: string };
    return [before, after].filter(Boolean).join(' … ') || undefined;
  } catch {
    return undefined;
  }
}

function clamp(value: string | undefined, max: number): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}

export async function suggestTags(input: SuggestTagsInput): Promise<string[]> {
  const goal = db
    .select({ title: goals.title })
    .from(goals)
    .where(eq(goals.status, 'ACTIVE'))
    .get()?.title;

  const payload = {
    text: clamp(input.text, 2000) ?? input.text.slice(0, 2000),
    note: clamp(input.note, 2000),
    surrounding: clamp(input.surrounding, 2000),
    bookTitle: clamp(input.bookTitle, 200),
    author: clamp(input.author, 200),
    existingTags: input.existingTags.slice(0, 60),
    goal: clamp(goal ?? undefined, 200),
  };

  const { samwellMode, cloudBaseUrl } = useSettingsStore.getState();

  if (samwellMode === 'cloud') {
    if (!cloudBaseUrl) {
      throw new Error('Grand Maester Samwell is not set up in this build.');
    }
    if (input.bookId && isCloudBarred(input.bookId)) {
      throw new Error('Its publisher asks that its posts are not sent to cloud AI, so tags for this one are yours to write.');
    }
    const controller = new AbortController();
    // Matches compass-api.ts's ANALYSIS_TIMEOUT_MS — same runStructuredAnalysis
    // backend, and removing its completion-token cap means a legitimately
    // longer reasoning pass can now take this long to finish.
    const timer = setTimeout(() => controller.abort(), 60_000);
    let res: Response;
    try {
      res = await fetch(`${cloudBaseUrl}/tags/suggest`, {
        method: 'POST',
        headers: await cloudJsonHeaders(),
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch {
      throw new Error('Cannot reach Grand Maester Samwell. Check your connection.');
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 429) {
      throw new Error('Grand Maester Samwell has reached the current usage limit.');
    }
    if (!res.ok) {
      // Keep the status: a generic failure string hides whether this was a bad
      // request, a cold server, or the model failing to produce usable tags.
      const detail = await res.text().catch(() => '');
      console.warn('[Samwell Cloud] tag suggest failed', res.status, detail.slice(0, 300));
      throw new Error(`Couldn't suggest tags (${res.status}). Try again.`);
    }
    const parsed = SuggestTagsResponseSchema.safeParse(await res.json());
    const tags = parsed.success ? normalizeTags(parsed.data.tags) : [];
    if (tags.length === 0) {
      throw new Error("Couldn't suggest tags for this passage.");
    }
    return tags;
  }

  if (!isEngineLoaded()) {
    throw new Error('Load a local model in Settings, or switch to Grand Maester Samwell, to suggest tags.');
  }

  const instructions = `${SUGGEST_TAGS_PROMPT}\n\n${SUGGEST_TAGS_LOCAL_FORMAT}`;
  // The surrounding text is the first thing to go when the device's window is
  // small: the passage itself is what is being tagged.
  const whole = JSON.stringify(payload);
  const message =
    instructions.length + whole.length > oneShotBudgetChars()
      ? JSON.stringify({ ...payload, surrounding: undefined })
      : whole;

  // Reasoning arrives inline on this path too, and a `<think>` block parses
  // into a list of nonsense tags rather than failing loudly.
  const tags = normalizeTags(splitThinking(await oneShot({ instructions, input: message })).visible);
  if (tags.length === 0) {
    throw new Error("Couldn't suggest tags for this passage.");
  }
  return tags;
}
