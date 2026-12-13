import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import {
  normalizeTags,
  SUGGEST_TAGS_PROMPT,
  SuggestTagsRequestSchema,
  SuggestTagsModelSchema,
  SuggestTagsResponseSchema,
} from 'samwell-shared';

import { runStructuredAnalysis } from './structured-analysis.js';
import { getUtilityModelId, recordUsageEvent } from './db.js';
import { requireOpenRouterKey } from './http-helpers.js';
import { readIdentity } from './identity.js';
import { requestBodyLimit } from './run-request.js';
import { admitUtilityCall } from './utility-admission.js';

/** A request for one of these is a few kilobytes of text; anything larger is not one. */
const BODY_LIMIT_BYTES = 64 * 1024;

export const tagsRoutes = new Hono();

tagsRoutes.post('/suggest', requestBodyLimit(BODY_LIMIT_BYTES), async (c) => {
  requireOpenRouterKey();
  const { id: accountId } = await readIdentity(c);
  await admitUtilityCall(accountId);

  const parsed = SuggestTagsRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    throw new HTTPException(400, { message: parsed.error.message });
  }

  const modelId = await getUtilityModelId();
  const usageEventId = `tags-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  await recordUsageEvent({
    id: usageEventId,
    accountId,
    modelId,
    countsTowardLimit: true,
    kind: 'tag_suggest',
  });

  // No tight token cap here: reasoning-capable models spend completion tokens on
  // reasoning before they emit the JSON, so a small budget gets exhausted first and
  // the structured output never validates. The reply is a handful of tokens anyway.
  const result = await runStructuredAnalysis({
    modelId,
    systemPrompts: [SUGGEST_TAGS_PROMPT],
    messages: [{ role: 'user', content: JSON.stringify(parsed.data) }],
    // Validated loosely, then normalized down to the contract — see
    // SuggestTagsModelSchema.
    schema: SuggestTagsModelSchema,
    usageEventId,
    failureCode: 'tag_suggest_failed',
  });

  const tags = normalizeTags(result.tags);
  // Every candidate was junk (empty, too long, all punctuation). That's a
  // failed generation, not a suggestion worth showing.
  if (tags.length === 0) {
    throw new HTTPException(502, { message: 'tag_suggest_failed' });
  }
  return c.json(SuggestTagsResponseSchema.parse({ tags }));
});
