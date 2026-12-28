import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import {
  JOURNAL_PROMPT,
  JournalModelSchema,
  JournalRequestSchema,
  JournalResponseSchema,
  normalizeJournalWriteUp,
} from 'samwell-shared';

import { getUtilityModelId, recordUsageEvent } from './db.js';
import { requireOpenRouterKey } from './http-helpers.js';
import { readIdentity } from './identity.js';
import { requestBodyLimit } from './run-request.js';
import { admitUtilityCall } from './utility-admission.js';
import { runStructuredAnalysis } from './structured-analysis.js';

export const journalRoutes = new Hono();

/**
 * What Samwell writes down about someone after a conversation goes quiet.
 *
 * Nothing is stored here: the notes go back to the device and live there, the
 * same as every other journey note. The transcript arrives with zero data
 * retention on the provider (see `openrouter.ts`) and only ever holds messages
 * that already went to the cloud as chat turns.
 *
 * On the house, like compaction, and for the same reason: it is upkeep the
 * reader never asked for by name, and spending their balance on it would be a
 * charge for something they cannot see. A plan is still required, so the route
 * is not a free summarizer for anyone holding an account.
 */
/** `JournalRequestSchema`'s caps come to about 25,000 characters, at up to three bytes each. */
const BODY_LIMIT_BYTES = 128 * 1024;

journalRoutes.post('/notes', requestBodyLimit(BODY_LIMIT_BYTES), async (c) => {
  requireOpenRouterKey();
  const { id: accountId } = await readIdentity(c);
  await admitUtilityCall(accountId);

  const parsed = JournalRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    throw new HTTPException(400, { message: parsed.error.message });
  }

  const modelId = await getUtilityModelId();
  const usageEventId = `journal-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  await recordUsageEvent({
    id: usageEventId,
    accountId,
    modelId,
    countsTowardLimit: false,
    kind: 'journal_notes',
  });

  const result = await runStructuredAnalysis({
    modelId,
    systemPrompts: [JOURNAL_PROMPT],
    messages: [{ role: 'user', content: JSON.stringify(parsed.data) }],
    schema: JournalModelSchema,
    usageEventId,
    failureCode: 'journal_notes_failed',
  });

  const openIds = (parsed.data.openCommitments ?? []).map((item) => item.id);
  return c.json(JournalResponseSchema.parse(normalizeJournalWriteUp(result, openIds)));
});
