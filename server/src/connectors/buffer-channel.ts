/**
 * A Buffer post names its channel by id, which means nothing to a reader. So
 * the model sends the channel's name too, that is what the reader approves,
 * and this checks the two are the same channel before anything is posted.
 * Without it, what they said yes to and where it went could differ.
 */
import { resultText } from './results.js';
import type { ConnectorSession } from './session.js';

/** Nothing was sent, and why, in words for the model. */
export class Refused extends Error {}

const bare = (name: string) => name.trim().replace(/^@/, '').toLowerCase();

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
}

/** Whether a channel's record names it that: any whole field, or, if it is not JSON, anywhere in the text. */
export function namesChannel(record: string, name: string): boolean {
  const wanted = bare(name);
  if (!wanted) return false;
  try {
    return strings(JSON.parse(record)).some((value) => bare(value) === wanted);
  } catch {
    return record.toLowerCase().includes(wanted);
  }
}

/** The post as Buffer takes it, once its channel is confirmed. */
export async function confirmChannel(
  session: ConnectorSession,
  { channelName, ...post }: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const channel = await session.call('buffer', 'get_channel', { channelId: post.channelId }, signal);
  if (channel.isError || !namesChannel(resultText('Buffer', channel), String(channelName))) {
    throw new Refused(
      `Nothing was posted: "${String(channelName)}" is not the name of that channel. Call buffer_list_channels and use the id and name exactly as it gives them.`,
    );
  }
  return post;
}
