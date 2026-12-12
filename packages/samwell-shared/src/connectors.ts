/**
 * The connectors Samwell can use: our own pinned list.
 *
 * A connector is somebody else's MCP server, and everything it says about
 * itself is untrusted text. So nothing it says reaches the model: which tools
 * exist, what they are called, what they are described as, what they take and
 * whether they change anything are all written here. A tool the server offers
 * that is not on this list is never offered to the model, and the server's own
 * annotations ("this one is read only") are never read.
 *
 * Both sides read it. The server turns each entry into a tool; the app draws
 * the cards from it and words the question it asks before a write.
 *
 * Checked against each provider's docs on 2026-12-10 (Buffer) and 2026-12-13
 * (Notion, Readwise):
 * https://developers.buffer.com/guides/integrations/mcp.html
 * https://developers.notion.com/guides/mcp/get-started-with-mcp
 * https://readwise.io/mcp
 *
 * Notion and Readwise publish tool names and descriptions but no parameter
 * schemas, so the parameters pinned below were the ones their docs and
 * examples name. Readwise's have since been checked against the server's own
 * `tools/list` (2026-12-13): every property pinned exists, and the two it
 * requires (`vector_search_term`, `query`) are required here.
 *
 * Google Calendar was built here and taken out until the Google client exists:
 * its entry is in git history (read-only, three calendar scopes).
 */
import { toolDefinition } from '@tanstack/ai/client';
import { z } from 'zod';

export const CONNECTOR_IDS = ['buffer', 'notion', 'readwise'] as const;

export type ConnectorId = (typeof CONNECTOR_IDS)[number];

export function isConnectorId(value: unknown): value is ConnectorId {
  return typeof value === 'string' && (CONNECTOR_IDS as readonly string[]).includes(value);
}

export interface ConnectorTool {
  /** The provider's own name for it, which is what gets called. */
  name: string;
  /** Ours. The only words about the tool the model reads. */
  description: string;
  inputSchema: z.ZodObject;
  /** Changes something at the provider, so the reader is asked first. */
  writes: boolean;
}

export interface ConnectorSpec {
  id: ConnectorId;
  label: string;
  /** The provider's MCP endpoint. Tokens are never sent anywhere else. */
  url: string;
  /** The narrowest the tools below need. */
  scopes: readonly string[];
  /** One line on the card: what Samwell can do with it. */
  summary: string;
  /** Said before connecting: what leaves, and who keeps it. */
  privacy: string;
  tools: readonly ConnectorTool[];
}

const id = (what: string) => z.string().min(1).max(200).describe(what);
const when = (what: string) => z.string().min(1).max(40).describe(what);
const pageToken = z.string().max(2_000).optional().describe('The cursor an earlier page returned.');

const BUFFER_POST_STATUSES = ['draft', 'needs_approval', 'scheduled', 'sending', 'sent', 'error'] as const;

export const BUFFER_POST_MODES = ['addToQueue', 'shareNext', 'shareNow', 'customScheduled'] as const;
export type BufferPostMode = (typeof BUFFER_POST_MODES)[number];

/**
 * The longest post or idea the reader is asked to approve. Past this nobody
 * reads it all, and no network Buffer posts to takes it.
 */
const MAX_POST_CHARACTERS = 10_000;

const buffer: ConnectorSpec = {
  id: 'buffer',
  label: 'Buffer',
  url: 'https://mcp.buffer.com/mcp',
  scopes: ['offline_access', 'account:read', 'posts:read', 'posts:write', 'ideas:read', 'ideas:write', 'insights:read'],
  summary: 'Draft, schedule and check your social posts.',
  privacy: "Samwell's thinking stays private. What he sends to Buffer is kept by Buffer.",
  tools: [
    {
      name: 'get_account',
      description:
        "Reads the user's Buffer account and its organizations. Start here: the other Buffer tools need an organization id from it.",
      inputSchema: z.object({}),
      writes: false,
    },
    {
      name: 'list_channels',
      description: 'Lists the social channels connected to a Buffer organization, with their ids and names.',
      inputSchema: z.object({ organizationId: id('From get_account.') }),
      writes: false,
    },
    {
      name: 'list_posts',
      description:
        'Lists posts in a Buffer organization: drafts, scheduled and sent. Can be narrowed to channels or statuses, with metrics for sent posts.',
      inputSchema: z.object({
        organizationId: id('From get_account.'),
        channelIds: z.array(z.string()).max(50).optional().describe('Only these channels.'),
        status: z.array(z.enum(BUFFER_POST_STATUSES)).optional().describe('Only posts in these states.'),
        includeMetrics: z.boolean().optional(),
        first: z.number().int().min(1).max(50).optional().describe('How many to return. 20 if left out.'),
        after: pageToken,
      }),
      writes: false,
    },
    {
      name: 'get_post',
      description: 'Reads one Buffer post by its id, with its metrics if asked.',
      inputSchema: z.object({ postId: id('From list_posts.'), includeMetrics: z.boolean().optional() }),
      writes: false,
    },
    {
      name: 'get_aggregated_post_metrics',
      description: "Totals how the user's sent posts did between two dates.",
      inputSchema: z.object({
        organizationId: id('From get_account.'),
        startDateTime: when('ISO 8601 with an offset, for example 2026-01-01T00:00:00Z.'),
        endDateTime: when('ISO 8601 with an offset. At most 365 days after the start.'),
        channelIds: z.array(z.string()).min(1).max(50).optional().describe('Only these channels.'),
      }),
      writes: false,
    },
    {
      name: 'list_ideas',
      description: 'Lists the post ideas saved in a Buffer organization.',
      inputSchema: z.object({
        organizationId: id('From get_account.'),
        first: z.number().int().min(1).max(50).optional(),
        after: pageToken,
      }),
      writes: false,
    },
    {
      name: 'create_post',
      description:
        'Creates a text post on one Buffer channel: added to the queue, shared next, shared now, scheduled for a time, or saved as a draft. The user is asked before it is sent. Text only: no images or video.',
      inputSchema: z.object({
        channelId: id('From list_channels.'),
        // Ours, not Buffer's: it is what the reader is shown, and the server
        // checks it against the channel before anything is posted.
        channelName: z
          .string()
          .min(1)
          .max(200)
          .describe("That channel's name exactly as list_channels gives it. The user is shown it."),
        text: z.string().min(1).max(MAX_POST_CHARACTERS).describe('The post, exactly as it should read.'),
        mode: z
          .enum(BUFFER_POST_MODES)
          .describe('When it goes out. customScheduled needs dueAt. shareNow publishes at once.'),
        schedulingType: z
          .enum(['automatic', 'notification'])
          .describe('automatic unless the user wants a reminder to post it themselves.'),
        dueAt: when('ISO 8601 with an offset, in the future. Only with customScheduled.').optional(),
        saveToDraft: z.boolean().optional().describe('True to keep it as a draft instead of scheduling it.'),
      }),
      writes: true,
    },
    {
      name: 'create_idea',
      description: 'Saves a post idea in Buffer to work on later. Nothing is published. The user is asked first.',
      inputSchema: z.object({
        organizationId: id('From get_account.'),
        content: z.object({
          title: z.string().max(300).optional(),
          text: z.string().min(1).max(MAX_POST_CHARACTERS),
        }),
      }),
      writes: true,
    },
  ],
};

/** The longest note the reader is asked to approve as a Notion page. */
const MAX_NOTE_CHARACTERS = 10_000;

const notion: ConnectorSpec = {
  id: 'notion',
  label: 'Notion',
  url: 'https://mcp.notion.com/mcp',
  scopes: ['default'],
  summary: 'Find your pages and save notes to them.',
  privacy: "Samwell's thinking stays private. What he asks Notion for, and anything he saves there, is kept by Notion.",
  tools: [
    {
      name: 'notion-search',
      description: 'Searches the pages and databases the user can open in Notion, by keywords or a title.',
      inputSchema: z.object({ query: z.string().min(1).max(500).describe('Short keywords or a title.') }),
      writes: false,
    },
    {
      name: 'notion-fetch',
      description: 'Reads one Notion page, database or data source in full, by its address or id.',
      inputSchema: z.object({ id: id('A Notion address or id, from notion-search.') }),
      writes: false,
    },
    {
      name: 'notion-list-pages',
      description: "Lists pages from the user's Notion sidebar: recent, favorites, shared or private.",
      inputSchema: z.object({
        source: z.enum(['recent', 'favorites', 'shared', 'private']).optional().describe('recent if left out.'),
        limit: z.number().int().min(1).max(200).optional().describe('20 is usually enough.'),
      }),
      writes: false,
    },
    {
      name: 'notion-create-pages',
      description:
        'Saves one new Notion page: a title and text in Markdown. The user is asked before it is saved. Text only: no files, and nothing existing is changed.',
      inputSchema: z.object({
        parent: z
          .object({ page_id: id('The page to put it under, from notion-search.') })
          .optional()
          .describe('Only when the user named where it goes.'),
        pages: z
          .array(
            z.object({
              properties: z.object({ title: z.string().min(1).max(300).describe('The page title.') }),
              content: z.string().min(1).max(MAX_NOTE_CHARACTERS).describe('The note, exactly as it should read.'),
            }),
          )
          .length(1),
      }),
      writes: true,
    },
  ],
};

const READER_LOCATIONS = ['new', 'later', 'shortlist', 'archive', 'feed'] as const;
const HIGHLIGHT_FIELDS = ['document_author', 'document_title', 'highlight_note', 'highlight_plaintext', 'highlight_tags'] as const;
const documentId = id('From reader_search_documents or reader_list_documents.');

const readwise: ConnectorSpec = {
  id: 'readwise',
  label: 'Readwise',
  url: 'https://mcp2.readwise.io/mcp',
  // Readwise's server turns away any token without all three: no `openid` is
  // "invalid_token", and no `write` is "insufficient_scope", even to read. So
  // the token can change a library, and what keeps Samwell to reading is that
  // every tool below is a read: the model is only ever given these.
  scopes: ['openid', 'read', 'write'],
  summary: 'Search your highlights and your reading list.',
  privacy: "Samwell's thinking stays private. What he asks Readwise for is kept by Readwise.",
  tools: [
    {
      name: 'readwise_search_highlights',
      description:
        "Searches the user's Readwise highlights by meaning, and by text in a field such as the book title, the author or their own note.",
      inputSchema: z.object({
        vector_search_term: z.string().min(1).max(500).describe('What the highlight is about, in a few words.'),
        full_text_queries: z
          .array(
            z.object({
              field_name: z.enum(HIGHLIGHT_FIELDS),
              search_term: z.string().min(1).max(300),
            }),
          )
          .max(5)
          .optional(),
        limit: z.number().int().min(1).max(100).optional().describe('20 is usually enough.'),
      }),
      writes: false,
    },
    {
      name: 'readwise_list_highlights',
      description: "Lists the user's Readwise highlights, newest first, for one book or since a date.",
      inputSchema: z.object({
        page_size: z.number().int().min(1).max(100).optional().describe('20 is usually enough.'),
        page: z.number().int().min(1).max(1_000).optional().describe('From 1.'),
        book_id: z.number().int().min(0).optional().describe('Only this book, from an earlier result.'),
        highlighted_at_gt: when('ISO 8601, for example 2026-01-01T00:00:00Z. Only highlights after it.').optional(),
      }),
      writes: false,
    },
    {
      name: 'readwise_get_daily_review',
      description: "Gets today's Readwise daily review: the highlights it chose to bring back.",
      inputSchema: z.object({}),
      writes: false,
    },
    {
      name: 'reader_search_documents',
      description: "Searches the full text of the user's Readwise Reader library: saved articles, books, PDFs and feeds.",
      inputSchema: z.object({
        query: z.string().min(1).max(500).describe('What to look for.'),
        category_in: z.array(z.string().max(40)).max(10).optional().describe('For example article.'),
        location_in: z.array(z.enum(READER_LOCATIONS)).max(5).optional(),
        author_search: z.string().max(200).optional(),
        published_date_gt: when('A date, for example 2026-01-01. Only documents published after it.').optional(),
        tags_in: z.array(z.string().max(100)).max(10).optional(),
        limit: z.number().int().min(1).max(100).optional().describe('20 if left out.'),
      }),
      writes: false,
    },
    {
      name: 'reader_list_documents',
      description:
        "Lists the user's Readwise Reader documents, newest first, in one place (new, later, shortlist, archive or feed).",
      inputSchema: z.object({
        location: z.enum(READER_LOCATIONS).optional(),
        category: z.string().max(40).optional().describe('For example article.'),
        tag: z.array(z.string().max(100)).max(10).optional(),
        updated_after: when('ISO 8601. Only documents changed after it.').optional(),
        limit: z.number().int().min(1).max(50).optional().describe('10 is usually enough.'),
        page_cursor: pageToken,
      }),
      writes: false,
    },
    {
      name: 'reader_get_document_details',
      description: 'Reads one Reader document in full, with its details, by its id.',
      inputSchema: z.object({ document_id: documentId }),
      writes: false,
    },
    {
      name: 'reader_get_document_highlights',
      description: 'Lists every highlight and note the user made in one Reader document.',
      inputSchema: z.object({ document_id: documentId }),
      writes: false,
    },
    {
      name: 'reader_list_tags',
      description: "Lists the tags the user has in Readwise Reader.",
      inputSchema: z.object({}),
      writes: false,
    },
  ],
};

export const CONNECTORS: Record<ConnectorId, ConnectorSpec> = { buffer, notion, readwise };

/** What a connector's tool is called in a turn: `buffer_create_post`. */
export function connectorToolName(connectorId: ConnectorId, tool: string): string {
  return `${connectorId}_${tool}`;
}

/** The connector and tool behind a name in a turn, or null if it is not one of ours. */
export function findConnectorTool(name: string): { connector: ConnectorSpec; tool: ConnectorTool } | null {
  for (const connectorId of CONNECTOR_IDS) {
    const connector = CONNECTORS[connectorId];
    const tool = connector.tools.find((candidate) => connectorToolName(connectorId, candidate.name) === name);
    if (tool) return { connector, tool };
  }
  return null;
}

/**
 * One connector tool as `@tanstack/ai` takes it.
 *
 * Lazy, so a request carries only the names until the model asks about one,
 * about 200 tokens: a reader with both connectors would otherwise send some
 * thirteen schemas with every message. A write waits for the reader's yes.
 */
export function connectorToolDefinition(connectorId: ConnectorId, tool: ConnectorTool) {
  return toolDefinition({
    name: connectorToolName(connectorId, tool.name),
    description: tool.description,
    inputSchema: tool.inputSchema,
    needsApproval: tool.writes,
    lazy: true,
  });
}

/** One connector as `GET /connectors` reports it for this account. */
export interface ConnectorStatus {
  id: ConnectorId;
  connected: boolean;
  /** Switched on, so Samwell may use it. */
  enabled: boolean;
  /** The provider no longer accepts the sign-in: connect again. */
  needsReconnect: boolean;
}

/** The URL schemes the three builds register. See `app.config.js`. */
export const CONNECTOR_RETURN_SCHEMES = ['opencitadel', 'opencitadel-dev', 'opencitadel-preview'] as const;

/**
 * Where the sign-in comes back to inside the app, after the scheme. Under
 * `callback`, which `+native-intent` already keeps away from the router.
 */
export const CONNECTOR_RETURN_PATH = 'callback/connectors';
