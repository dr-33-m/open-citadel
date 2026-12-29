/**
 * How a connector's tools are worded: the question before a write, and the
 * line while one runs.
 *
 * The question has to show who gets the data and exactly what they get, so
 * every argument that carries the reader's words or decides what happens to
 * them is set out, not summarised.
 */
import { findConnectorTool } from 'samwell-shared';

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

function notionPage(input: unknown): ApprovalCopy {
  const pages = field(input, 'pages');
  const page = Array.isArray(pages) ? pages[0] : undefined;
  const parent = stringField(field(input, 'parent'), 'page_id');
  return {
    title: 'Save this note to Notion?',
    body: 'Notion gets exactly this, and keeps it. Nothing already in Notion is changed.',
    fields: [
      { label: 'TITLE', value: stringField(field(page, 'properties'), 'title') ?? '' },
      { label: 'NOTE', value: stringField(page, 'content') ?? '' },
      // Where it lands decides who in a shared workspace can read it.
      ...(parent ? [{ label: 'INSIDE THE PAGE', value: parent }] : []),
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
