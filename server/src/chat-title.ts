import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import {
  normalizeChatTitle,
  SUGGEST_CHAT_TITLE_PROMPT,
  SuggestChatTitleModelSchema,
  SuggestChatTitleRequestSchema,
  SuggestChatTitleResponseSchema,
} from 'samwell-shared';

import { runStructuredAnalysis } from './structured-analysis.js';
import { getUtilityModelId, recordUsageEvent } from './db.js';
import { requireOpenRouterKey } from './http-helpers.js';
import { readIdentity } from './identity.js';

export const chatTitleRoutes = new Hono();

chatTitleRoutes.post('/title', async (c) => {
  requireOpenRouterKey();
  const { id: accountId } = await readIdentity(c);

  const parsed = SuggestChatTitleRequestSchema.safeParse(await c.req.json());
  if (!parsed.success) {
    throw new HTTPException(400, { message: parsed.error.message });
  }

  const modelId = await getUtilityModelId();
  const usageEventId = `chat-title-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  await recordUsageEvent({
    id: usageEventId,
    accountId,
    modelId,
    countsTowardLimit: true,
    kind: 'chat_title',
  });

  // Validated loosely, then trimmed to fit — see SuggestChatTitleModelSchema.
  const result = await runStructuredAnalysis({
    modelId,
    systemPrompts: [SUGGEST_CHAT_TITLE_PROMPT],
    messages: [{ role: 'user', content: JSON.stringify(parsed.data) }],
    schema: SuggestChatTitleModelSchema,
    usageEventId,
    failureCode: 'chat_title_failed',
  });

  const title = normalizeChatTitle(result.title);
  // Normalizing can empty a title that was nothing but quotes or punctuation.
  // That's a failed generation, not a title worth showing.
  if (!title) {
    throw new HTTPException(502, { message: 'chat_title_failed' });
  }

  return c.json(SuggestChatTitleResponseSchema.parse({ title }));
});
