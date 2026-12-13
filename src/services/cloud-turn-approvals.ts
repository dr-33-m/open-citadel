/**
 * What a cloud turn is waiting on the reader to allow, and their answer.
 *
 * A run that reaches a tool needing a go-ahead ends with an interrupt. Each
 * one is asked about, then all of them are answered together, which sends the
 * continuation.
 */
import type { ChatClient } from '@tanstack/ai-client';

export type ApprovalAsk = { id: string; toolName: string; input: unknown };

/** The reason `@tanstack/ai` gives an interrupt that wants a yes or no. */
const APPROVAL_REASON = 'tool_call';

export function waitingApprovals(client: ChatClient): ApprovalAsk[] {
  const open = client
    .getInterrupts()
    .filter((interrupt) => interrupt.reason === APPROVAL_REASON && interrupt.status === 'pending');
  if (open.length === 0) return [];

  const calls = client
    .getMessages()
    .flatMap((message) => message.parts.flatMap((part) => (part.type === 'tool-call' ? [part] : [])));

  return open.flatMap((interrupt) => {
    /*
     * Read from the tool call, not the interrupt. An interrupt only names its
     * tool when the server's definition of it matches this build's exactly,
     * and the server is deployed ahead of the app: a reworded description is
     * enough to differ. The call it belongs to says what it is either way.
     */
    const call = calls.find((part) => part.approval?.id === interrupt.id);
    return call ? [{ id: interrupt.id, toolName: call.name, input: call.input }] : [];
  });
}

/** Answers every open approval at once. One with no answer is a no. */
export function answerApprovals(client: ChatClient, answers: ReadonlyMap<string, boolean>): void {
  client.resolveInterrupts((interrupt) => {
    if (interrupt.reason !== APPROVAL_REASON) {
      // Nothing this app can answer, so say so rather than leave it open.
      interrupt.cancel();
      return undefined;
    }
    const approved = answers.get(interrupt.id) ?? false;
    // `generic` is the same question from a definition that differs (see
    // above), and wants the answer as an object.
    const resolve = interrupt.resolveInterrupt as (answer: boolean | { approved: boolean }) => void;
    resolve(interrupt.kind === 'generic' ? { approved } : approved);
    return undefined;
  });
}
