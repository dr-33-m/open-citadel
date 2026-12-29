/**
 * A chat about a post whose publisher keeps it from cloud AI, on its way to the
 * cloud. The chat may have been started on the phone, or before the publisher
 * asked, so its opening message can hold the post's words: they are taken out
 * here, where every cloud turn passes, and Samwell is told why. Pure.
 */
export function withoutBarredGrounding<M extends { role: string; content: string }>(messages: readonly M[], instead: string): M[] {
  return messages.map((message) => (message.role === 'system' ? { ...message, content: instead } : message));
}
