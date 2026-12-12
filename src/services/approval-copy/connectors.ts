/**
 * How a connector's tools are worded: the question before a write, and the
 * line while one runs.
 *
 * The question has to show who gets the data and exactly what they get, so
 * every argument that carries the reader's words or decides what happens to
 * them is set out, not summarised.
 */
import { findConnectorTool, type BufferPostMode } from 'samwell-shared';

import { field, stringField, type ApprovalCopy, type ApprovalField } from '@/services/approval-copy/base';

/** TanStack's own tool for asking what a lazy tool takes. Connector tools are lazy. */
const DISCOVERY_TOOL = '__lazy__tool__discovery__';

/** The line under the transcript while one of these is in hand, or null if it is not one. */
export function connectorToolStatus(toolName: string, { allowed = false } = {}): string | null {
  if (toolName === DISCOVERY_TOOL) return 'Checking what he can use…';
  const found = findConnectorTool(toolName);
  if (!found) return null;
  const { label } = found.connector;
  if (!found.tool.writes) return `Asking ${label}…`;
  return allowed ? `Sending it to ${label}…` : 'Waiting for your OK…';
}

const WHEN: Record<BufferPostMode, string> = {
  addToQueue: 'Added to your queue',
  shareNext: 'Next in your queue',
  shareNow: 'Published right away',
  customScheduled: 'Scheduled',
};

/** In the reader's own time. Anything unreadable is shown as it was sent. */
function localTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function bufferPost(input: unknown): ApprovalCopy {
  const mode = stringField(input, 'mode') as BufferPostMode | undefined;
  const dueAt = stringField(input, 'dueAt');
  const draft = field(input, 'saveToDraft') === true;

  let when = (mode && WHEN[mode]) ?? mode ?? 'Added to your queue';
  if (dueAt) when = `${when} for ${localTime(dueAt)}`;
  if (draft) when = `Saved as a draft${dueAt ? ` for ${localTime(dueAt)}` : ''}`;
  if (stringField(input, 'schedulingType') === 'notification') when = `${when}. Buffer reminds you to post it`;

  const now = mode === 'shareNow' && !draft;
  return {
    title: draft ? 'Save this draft to Buffer?' : now ? 'Post this now?' : 'Send this post to Buffer?',
    body: 'Buffer gets exactly this, and keeps it.',
    fields: [
      { label: 'CHANNEL', value: stringField(input, 'channelName') ?? 'Unnamed channel' },
      { label: 'WHEN', value: when },
      { label: 'POST', value: stringField(input, 'text') ?? '' },
    ],
    confirmLabel: draft ? 'SAVE DRAFT' : now ? 'POST IT' : 'SEND IT',
    destructive: false,
    once: true,
  };
}

function bufferIdea(input: unknown): ApprovalCopy {
  const content = field(input, 'content');
  const title = stringField(content, 'title');
  return {
    title: 'Save this idea to Buffer?',
    body: 'Buffer gets exactly this, and keeps it. Nothing is published.',
    fields: [
      ...(title ? [{ label: 'TITLE', value: title }] : []),
      { label: 'IDEA', value: stringField(content, 'text') ?? '' },
    ],
    confirmLabel: 'SAVE IT',
    destructive: false,
    once: true,
  };
}

function notionPage(input: unknown): ApprovalCopy {
  const pages = field(input, 'pages');
  const page = Array.isArray(pages) ? pages[0] : undefined;
  return {
    title: 'Save this note to Notion?',
    body: 'Notion gets exactly this, and keeps it. Nothing already in Notion is changed.',
    fields: [
      { label: 'TITLE', value: stringField(field(page, 'properties'), 'title') ?? '' },
      { label: 'NOTE', value: stringField(page, 'content') ?? '' },
    ],
    confirmLabel: 'SAVE IT',
    destructive: false,
    once: true,
  };
}

/** Every argument as it will be sent, for a write with no wording of its own yet. */
function allFields(input: unknown): ApprovalField[] {
  if (!input || typeof input !== 'object') return [];
  return Object.entries(input).map(([key, value]) => ({
    label: key.toUpperCase(),
    value: typeof value === 'string' ? value : JSON.stringify(value),
  }));
}

export function connectorApprovalCopy(toolName: string, input: unknown): ApprovalCopy | null {
  const found = findConnectorTool(toolName);
  if (!found) return null;
  if (toolName === 'buffer_create_post') return bufferPost(input);
  if (toolName === 'buffer_create_idea') return bufferIdea(input);
  if (toolName === 'notion_notion-create-pages') return notionPage(input);
  const { label } = found.connector;
  return {
    title: `Change something in ${label}?`,
    body: `${label} gets exactly this, and keeps it.`,
    fields: allFields(input),
    confirmLabel: 'SEND IT',
    destructive: false,
    once: true,
  };
}
