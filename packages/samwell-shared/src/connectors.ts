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
 * Checked against each provider's docs on 2026-12-10:
 * https://developers.buffer.com/guides/integrations/mcp.html
 * https://developers.google.com/workspace/calendar/api/guides/configure-mcp-server
 */
import { toolDefinition } from '@tanstack/ai/client';
import { z } from 'zod';

export const CONNECTOR_IDS = ['buffer', 'google_calendar'] as const;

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

/* Google asks for local time with no offset unless the reader named one. */
const localTime = (what: string) =>
  when(`${what} ISO 8601 local time with no offset and no Z, unless the user named a time zone.`);
const timeZone = z.string().max(60).optional().describe('IANA name, only when the user names a time zone.');
const calendarId = z.string().max(300).optional().describe('From list_calendars. Their main calendar if left out.');

const googleCalendar: ConnectorSpec = {
  id: 'google_calendar',
  label: 'Google Calendar',
  url: 'https://calendarmcp.googleapis.com/mcp/v1',
  scopes: [
    'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
    'https://www.googleapis.com/auth/calendar.events.readonly',
    'https://www.googleapis.com/auth/calendar.events.freebusy',
  ],
  summary: 'See what is on your calendar and find free time. He cannot change it.',
  privacy: "Samwell's thinking stays private. What he asks Google Calendar for is kept by Google.",
  tools: [
    {
      name: 'list_calendars',
      description: "Lists the user's calendars and their ids.",
      inputSchema: z.object({ pageSize: z.number().int().min(1).max(100).optional(), pageToken }),
      writes: false,
    },
    {
      name: 'list_events',
      description:
        'Lists events on a calendar between two times. Without times it covers the next seven days from now.',
      inputSchema: z.object({
        calendarId,
        startTime: localTime('The start of the range.').optional(),
        endTime: localTime('The end of the range.').optional(),
        timeZone,
        fullText: z.string().max(300).optional().describe('Only events whose text matches.'),
        orderBy: z.enum(['default', 'startTime', 'startTimeDesc', 'lastModified']).optional(),
        pageSize: z.number().int().min(1).max(50).optional().describe('10 is usually enough.'),
        pageToken,
      }),
      writes: false,
    },
    {
      name: 'search_events',
      description: "Searches the user's main calendar by topic, when you do not know the dates.",
      inputSchema: z.object({
        query: z.string().min(1).max(500),
        pageSize: z.number().int().min(1).max(50).optional(),
        pageToken,
      }),
      writes: false,
    },
    {
      name: 'get_event',
      description: 'Reads one event in full by its id.',
      inputSchema: z.object({ eventId: id('From list_events or search_events.'), calendarId }),
      writes: false,
    },
    {
      name: 'suggest_time',
      description:
        "Finds free time between two moments across calendars. For the user alone, pass their own calendar's id (their email, from list_calendars).",
      inputSchema: z.object({
        attendeeEmails: z.array(z.string().max(300)).min(1).max(20),
        startTime: localTime('The start of the range.'),
        endTime: localTime('The end of the range.'),
        timeZone,
        durationMinutes: z.number().int().min(5).max(1_440).optional().describe('30 if left out.'),
        preferences: z
          .object({
            startHour: z.string().max(5).optional().describe('HH:mm'),
            endHour: z.string().max(5).optional().describe('HH:mm'),
            excludeWeekends: z.boolean().optional(),
          })
          .optional(),
      }),
      writes: false,
    },
  ],
};

export const CONNECTORS: Record<ConnectorId, ConnectorSpec> = { buffer, google_calendar: googleCalendar };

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
