import { onlineManager } from '@tanstack/react-query';
import { and, eq } from 'drizzle-orm';
import { ROUTER_MODEL, type SamwellBrain } from 'samwell-shared';
import { create } from 'zustand';

import { hasCloudIdentity } from '@/hooks/use-cloud-identity';
import { showToast } from '@/components/toast/toast-provider';
import { db } from '@/db/client';
import { books, chatMessages, chatSessions, readingProgress } from '@/db/schema';
import { reportHandled } from '@/lib/observe';
import { replyOutcome } from '@/lib/observe/events';
import { extractChapterTextToLocator } from '@/services/book-context';
import { articleChatPrompt, articleText } from '@/services/blogs/article-chat';
import { CLOUD_BARRED, isCloudBarred } from '@/services/blogs/cloud-permission';
import { episodeChatGrounding } from '@/services/podcasts/transcript/episode-chat';
import {
      messageRow,
    removeMessage,
    readMessages,
    removeSession,
    renameSession,
    type ChatMessage,
    type ChatSession,
} from '@/services/chat-sessions';
import { keepChatImages } from '@/services/chat-images';
import { spokenContent, type ChatImage } from '@/utils/chat-image';
import { cachedChatSessions, refreshChatSessions, updateCachedChatSessions } from '@/query-manager/chat-sessions';
import { conversationForTitle, RetitleError, suggestChatTitle } from '@/services/chat-title';
import {
    APPROVAL_REQUIRED_TOOLS,
    baselineTokens,
    ensureBookMarkers,
    executeToolCall,
    formatToolResultForLLM,
    promptAndToolsFor,
    toolStatus,
    type BookCandidate,
    type SamwellToolSchema,
    type ToolCallContext,
} from '@/services/chat-tools';
import { isToolCallMessage, TOOL_CALL_PREFIX } from '@/services/chat-transcript';
import { KEEP_GOING_MESSAGE, sayCloudTurnFailed, sayTurnPaused, sendCloudChatTurn } from '@/services/cloud-chat';
import { startReplyMetric } from '@/services/samwell-reply-metric';
import {
    estimateTokens,
    planReplay,
    remainingTokens,
    replayTokenBudget,
} from '@/services/context-budget';
import {
    ContextPressureError,
    createConversation,
    isContextOverflow,
    type Conversation,
    type TurnHooks,
    type TurnResult,
} from '@/services/device-llm/conversation';
import { engineGeneration, getEngine, isEngineLoaded } from '@/services/device-llm/engine';
import { afterErrand, errandRunning, runErrand } from '@/services/device-llm/errands';
import { markRunFinished, markRunStarted } from '@/services/device-llm/run-marker';
import { type KnownRef, refsInToolResults, repairRefMarkers } from '@/services/ref-markers';
import { withoutBarredGrounding } from '@/utils/barred-grounding';
import { splitThinking } from '@/utils/think-stream';
import { settleActivity, withBrain, withThought, type TurnActivity } from '@/utils/turn-activity';
import { deviceToolResultBudget, TOOL_RESULT_TOKEN_BUDGET } from '@/services/tool-limits';
import { useApprovalStore } from '@/stores/approval';
import { useModelStore } from '@/stores/model';
import { useSamwellSessionStore } from '@/stores/samwell-session';
import { useSettingsStore } from '@/stores/settings';
import { useSubscriptionStore } from '@/stores/subscription';

/**
 * Re-exported rather than redefined: a session is a session whichever surface
 * opened it, and the many call sites that already import these from here keep
 * working while the shapes live with the queries that produce them.
 */
export type { ChatMessage, ChatSession };

interface ChatStore {
  activeSession: ChatSession | null;
  messages: ChatMessage[];
  isGenerating: boolean;
  isThinking: boolean;
  isToolCalling: boolean;
  toolCallStatus: string | null;
  /** The tool actually running, so the indicator can pick a truthful shape
   *  rather than showing one generic "busy" glyph for every tool. */
  toolCallName: string | null;
  streamingContent: string;
  /** The steps and sources of the cloud turn in flight; null between turns. */
  streamingActivity: TurnActivity | null;
  thinkingContent: string;
  /** Measured thinking time for the turn in flight, in whole seconds. Set by
   *  the cloud path once the answer starts; null when unknown, and the trace
   *  row falls back to timing itself. */
  thinkingSeconds: number | null;
  /** The id of the assistant message that was just streamed in. The transcript
   *  skips the rise-and-fade entrance for it — it was already on screen as the
   *  streaming bubble, so animating its "arrival" is the flick the reader
   *  sees when a reply finishes. Cleared when the next turn starts. */
  lastStreamedMessageId: string | null;
  /** Why on-device Samwell had to stop, if he did: `context` when the turn no
   * longer fits the model's window even after compaction. The UI offers a way
   * forward from here rather than a failed reply. */
  deviceLimit: DeviceLimit | null;
  /** A summary/re-title pass is running and the reader is waiting on it. */
  titleRefreshing: boolean;
  /** The reader's message waits for the model to finish naming the last chat. */
  queuedBehindTitle: boolean;

  loadSessions(): Promise<void>;
  createSession(opts: {
    bookId?: string;
    title: string;
    contextText?: string;
    passageText?: string;
    /** A thought the user wrote down, which the chat is about instead of a passage. */
    thoughtText?: string;
    contextLocator?: string;
  }): Promise<string>;
  openSession(id: string): Promise<void>;
  /**
   * @param id The id the caller has already rendered this message under, so
   * the optimistic bubble and the committed one are the same React element
   * rather than two that swap. Minted here when absent.
   */
  sendMessage(content: string, id?: string, images?: ChatImage[]): Promise<void>;
  /**
   * Sends one of the reader's messages again: one that never got a reply. The
   * message moves to the end of the conversation under the same id, so its
   * bubble moves rather than being drawn twice. Says in a toast when Samwell
   * cannot send right now, and then leaves the message where it is.
   */
  resendMessage(id: string): Promise<void>;
  stopGeneration(): void;
  deleteSession(id: string): Promise<void>;
  updateSessionTitle(id: string, title: string): Promise<void>;
  /** Best-effort quick title from a bookless session's opening exchange.
   * Never throws — a failure just leaves the placeholder title in place. */
  maybeTitleFirstMessage(sessionId: string, userText: string, assistantText: string): Promise<void>;
  /**
   * Re-titles a past bookless chat from everything said in it, when the reader
   * asks (a swipe on its row). Resolves to the title it now has; rejects when
   * it could not, with a `RetitleError` when the reason is worth showing.
   */
  retitleSession(id: string): Promise<string>;
  /**
   * Resolves once no rename is using the local engine. Everything that resets
   * or generates on the engine waits here first, because a rename can now be
   * started from the history sheet at any moment, including just before a
   * switch or a send.
   */
  waitForRetitle(): Promise<void>;
  clearDeviceLimit(): void;
}

/**
 * What a bookless conversation is called before it has been named.
 *
 * Exported so the code that creates a session and anything that asks whether
 * one has been named yet mean the same string.
 */
export const NEW_CHAT_TITLE = 'New chat';

/**
 * Titles that are not a name yet: a new chat's, and the one Compass
 * conversations started with before the merge. One whose first title never
 * landed (offline, a failed call) is still named in the background, whichever
 * surface it began on.
 */
const PLACEHOLDER_TITLES: ReadonlySet<string> = new Set([NEW_CHAT_TITLE, 'New conversation']);

/**
 * A goal or check-in card belongs to the conversation that proposed it, so it
 * goes when that conversation does: another one opened, a new one started,
 * this one deleted. Sending clears it too: something new has been said, so
 * the card on screen is now the previous version.
 */
export function dropProposal(): void {
  useSamwellSessionStore.getState().set({ compassDraft: null, refining: false });
}

/**
 * The rename currently running. One at a time: on device it is a generation on
 * the one local engine, and `sendMessage` waits it out rather than share it.
 */
let titleRefineInFlight: Promise<string> | null = null;
/** Whether that rename is a local generation rather than a cloud call. */
let titleRefineOnEngine = false;

/**
 * Set by `stopGeneration`, cleared when a turn starts, read by the on-device
 * tool loop.
 *
 * Cancelling the engine ends the reply it is generating, but a reply that had
 * already asked for a tool still comes back carrying that request, and the
 * loop used to honour it: run the tool, send the result, and set the engine
 * generating again. That was the stop that did not stop.
 */
let stopRequested = false;

/**
 * Route one on-device token stream into the same store writes the cloud path
 * makes.
 *
 * Cloud gets two callbacks and keeps them apart: `onStreamingContent` never
 * touches the trace, `onThinkingContent` never touches the answer, and
 * `onThinkingDone` reports how long the reasoning took. On device there is one
 * undifferentiated channel, so the split happens here — but the writes it
 * produces are deliberately the same shape, because anything else makes the
 * two surfaces behave differently for no reason the reader could name.
 *
 * Writing both halves on every token is what made the bubble jump: during
 * reasoning it set `streamingContent` to an empty string over and over while
 * the trace grew, so the answer arrived as a jump from nothing rather than as
 * a continuation.
 *
 * Returns the function to call when the stream ends, which closes off the
 * timing for a reply that finished while still inside a reasoning block.
 */
function onDeviceStreamWriter() {
  let thinkingStartedAt: number | null = null;

  const finishThinking = () => {
    if (thinkingStartedAt === null) return;
    useChatStore.setState({
      thinkingSeconds: Math.max(1, Math.round((Date.now() - thinkingStartedAt) / 1000)),
    });
    thinkingStartedAt = null;
  };

  return {
    push(raw: string) {
      /*
       * Both channels are trimmed at the edges before they are shown.
       *
       * The markers are written with newlines around them — a model emits
       * `<think>\n … \n</think>\n\n` — so the raw split hands back a trace
       * that opens with a blank line and an answer that opens with two. Shown
       * verbatim, the first reads as a large unexplained gap above the
       * reasoning and the second as a tall empty bubble that collapses once
       * real text arrives. Trimming is safe on every pass because the whole
       * accumulated text is re-split each time.
       */
      const split = splitThinking(raw);

      if (split.isThinking) {
        // Measured from the first reasoning token, the same moment the server
        // starts its own clock.
        if (thinkingStartedAt === null) thinkingStartedAt = Date.now();
        useChatStore.setState({ isThinking: true, thinkingContent: split.thinking.trim() });
        return;
      }

      finishThinking();
      useChatStore.setState({
        isThinking: false,
        isToolCalling: false,
        toolCallStatus: null,
        toolCallName: null,
        /*
         * Trimmed at the front, because a reasoning model's first tokens after
         * `</think>` are the blank lines that separated the trace from the
         * answer. Passed through, they are content as far as the transcript is
         * concerned: the streaming bubble appears holding two empty lines, at
         * the height of a two-line reply, and then collapses to one line when
         * the first real sentence lands. Safe to trim on every pass because
         * the whole accumulated text is re-split each time, and no answer
         * legitimately opens with whitespace.
         */
        streamingContent: split.visible.trimStart(),
        // Carried over once the block closes, so the finished trace is there
        // to fold away rather than disappearing with the last thinking token.
        ...(split.thinking ? { thinkingContent: split.thinking.trim() } : {}),
      });
    },
    finish: finishThinking,
  };
}

function realMessageCount(messages: ChatMessage[]): number {
  return messages.filter((m) => m.role === 'user' || m.role === 'assistant').length;
}

// The identity line chats without a book used to store as their system
// message, kept only to recognise it in those chats. It is never sent: the
// server's persona says all of it and more, on device `promptAndToolsFor`
// does, and on top of either it was a second, older Samwell calling himself
// an AI. New chats without a book store no system message at all.
const LEGACY_BASE_IDENTITY =
  'Your name is Samwell. You are a curious, widely-read AI reading companion. ' +
  'Help the user think through ideas, discuss books and concepts, and connect ' +
  'what they read to their goals. Be precise, direct, and concise. Match your ' +
  'response length to the question and never pad.';

/** Whether a stored message is that old identity line, which no engine is sent. */
function isLegacyIdentity(message: ChatMessage): boolean {
  return message.role === 'system' && message.content === LEGACY_BASE_IDENTITY;
}

/*
 * No journey block here any more, and that is the point.
 *
 * It used to be concatenated into this seed at session creation, which froze
 * it: a chat started in March kept telling Samwell about the book you were
 * reading in March, forever. The live snapshot now travels with each cloud
 * turn from `cloud-chat.ts`, so both surfaces send the same thing and both
 * send it fresh.
 *
 * The on-device path sends none at all. Journey memory is cloud-only, and
 * removing it from the seed is what makes that true rather than nearly true:
 * an offline session used to get the reading half baked in here, and its
 * ~400 tokens were charged against a 4096-token window on every conversation.
 */


/**
 * How this store names a session or a message.
 *
 * Exported because `use-chat-sessions` has to mint a message id BEFORE
 * `sendMessage` runs, so the optimistic bubble can be drawn under the id the
 * message will be committed with. One definition, so the two can never
 * disagree about the shape of an id.
 */
export function uuid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// Aborts the cloud turn in flight. Module state, not store state: `stop` needs
// to reach it and nothing renders off it. Null between turns.
let cloudAbort: AbortController | null = null;

/** When to ask what a cut-off reply cost. The server had charged it 8 or 16 seconds after, on the 1.7.0 preview. */
const CUT_OFF_SETTLE_MS = [10_000, 20_000, 60_000];

function now(): string {
  return new Date().toISOString();
}

/** Why on-device generation had to stop. See {@link ChatStore.deviceLimit}. */
export type DeviceLimit = 'context';

/**
 * Generation steps one on-device turn may take: the first, and up to three
 * more after rounds of tool results.
 */
const MAX_DEVICE_STEPS = 4;

/**
 * The on-device conversation for the open chat.
 *
 * Rebuilt when the chat changes, when tools or thinking are switched, or when a
 * different model is woken, since a conversation renders through the chat
 * template of the model it was made with. Everything else (another chat's turn, a title, a tag suggestion using
 * the engine in between) it recovers from by itself: it rebuilds its history
 * into the cache on its next turn.
 */
let device: {
  conversation: Conversation;
  sessionId: string;
  generation: number;
  toolsOn: boolean;
  thinkingOn: boolean;
} | null = null;

/** What the tools of the on-device turn in flight need to know. Null between turns. */
let deviceTurn: {
  sessionId: string;
  bookId: string | null;
  /** Books offered this turn, so a recommendation still renders as a card
   *  when the model names one without emitting its marker. */
  suggestedBooks: BookCandidate[];
  /** Tokens already spoken for by earlier results this turn, so two tools do
   *  not size themselves against the same room. */
  committedTokens: number;
} | null = null;

/** Every entry this chat's tool results have shown Samwell, so the cards he names can be mended. */
function refsShownIn(sessionId: string): KnownRef[] {
  const rows = db
    .select({ content: chatMessages.content })
    .from(chatMessages)
    .where(and(eq(chatMessages.sessionId, sessionId), eq(chatMessages.role, 'tool')))
    .all();
  return refsInToolResults(rows.map((r) => r.content));
}

function dropDeviceConversation(): void {
  device?.conversation.dispose();
  device = null;
}

/**
 * On device, a new chat is named once the reader has left it, not straight
 * after its first reply.
 *
 * Naming it is a generation of its own, and it takes the model's cache: the
 * chat's next message then had to rebuild Samwell's instructions, tools and
 * history into it before a word came back, and on Gemma reload the decoder
 * first (see `device-llm/engine.ts`). Leaving a chat costs that rebuild
 * anyway, so the title rides on it.
 *
 * It never gets in the reader's way: it starts once a switch has settled, it
 * does not wake Samwell to run, and one chat at a time. A message sent while
 * one is being named waits for that one, with a toast saying so, and no other
 * starts (`finishBackgroundTitle`); the rest are named on the next switch.
 * Which chats need a name is read from the sessions themselves, so none is
 * lost to the app closing first.
 */
let backgroundTitleTimer: ReturnType<typeof setTimeout> | null = null;
/** Set when the reader sends: the chat being named finishes, and no other starts. */
let backgroundTitlesHeld = false;
/** Chats whose title failed this run, so a switch does not retry them forever. */
const titleFailed = new Set<string>();
/** Long enough for a chat switch or a sheet to finish moving first. */
const BACKGROUND_TITLE_DELAY_MS = 1500;

export function scheduleBackgroundTitles(): void {
  backgroundTitlesHeld = false;
  if (backgroundTitleTimer) clearTimeout(backgroundTitleTimer);
  backgroundTitleTimer = setTimeout(() => {
    backgroundTitleTimer = null;
    void titleLeftChats();
  }, BACKGROUND_TITLE_DELAY_MS);
}

/**
 * Lets the chat being named finish, so the reader's own message goes next.
 * Cutting it off wasted the work, and the chat came back to be named again.
 */
async function finishBackgroundTitle(): Promise<void> {
  backgroundTitlesHeld = true;
  if (backgroundTitleTimer) {
    clearTimeout(backgroundTitleTimer);
    backgroundTitleTimer = null;
  }
  await afterErrand();
}

async function titleLeftChats(): Promise<void> {
  if (errandRunning()) return;
  if (useSettingsStore.getState().samwellMode === 'cloud' || !isEngineLoaded()) return;

  const { activeSession } = useChatStore.getState();
  const waiting = cachedChatSessions('reading').filter(
    (s) => PLACEHOLDER_TITLES.has(s.title) && !s.bookId && s.id !== activeSession?.id && !titleFailed.has(s.id),
  );

  for (const session of waiting) {
    // The reader has started something since: it goes first.
    if (backgroundTitlesHeld || useChatStore.getState().isGenerating || !isEngineLoaded()) return;
    const conversation = conversationForTitle(readMessages(session.id));
    if (!conversation) continue;

    await runErrand('Naming your last chat first…', async () => {
      try {
        const title = await suggestChatTitle(conversation);
        const stillThere = cachedChatSessions('reading').some((s) => s.id === session.id);
        if (title && stillThere) await useChatStore.getState().updateSessionTitle(session.id, title);
      } catch (err) {
        titleFailed.add(session.id);
        console.warn('[Chat] Could not title a chat in the background:', err);
      }
    });
  }
}

/**
 * What this session tells the on-device model before anything is said: the
 * book or passage it is about. Null for a chat without a book.
 */
function deviceSessionContext(): string | null {
  const grounding = useChatStore.getState().messages.find((m) => m.role === 'system' && !isLegacyIdentity(m));
  return grounding?.content || null;
}

/**
 * The session's history as a conversation to rebuild into the model: as much
 * recent history as fits `tokenBudget`. Its context is not part of it; that
 * rides in the system turn (`deviceConversationFor`).
 *
 * Serves both jobs a conversation has, because they are the same operation:
 * starting one the model has never seen (a session reopened after a restart,
 * or after Samwell was woken again), and compacting one that has outgrown the
 * window. Starting used to send only the session's system message, so Samwell
 * came back with the book context but no memory of the conversation still on
 * screen — he could not answer a question about a book he had recommended a
 * message earlier. Cloud never had this problem: it sends the whole history
 * with every request.
 *
 * Silent by design: the recent exchange survives intact, so announcing it in
 * the transcript would be noise. Only the case compaction cannot fix
 * (`deviceLimit`) is ever surfaced to the reader.
 */
function replaySeed(tokenBudget: number, excludeMessageId?: string): { role: 'user' | 'assistant'; content: string }[] {
  const { messages } = useChatStore.getState();

  const history = messages
    .filter(
      (m) =>
        (m.role === 'user' || m.role === 'assistant') &&
        !isToolCallMessage(m.content) &&
        // The turn being sent right now is already in `messages`; replaying it
        // here would seed it into the conversation and then send it again.
        m.id !== excludeMessageId,
    )
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: spokenContent(m) }));

  const plan = planReplay(history, tokenBudget);
  if (__DEV__) console.log(`[Chat] Seeded conversation: replayed ${plan.messages.length} turn(s), dropped ${plan.dropped}`);
  return plan.messages;
}

/**
 * Runs one on-device tool call for the turn in flight, with everything the
 * transcript and the status line need around it.
 *
 * Handed to the conversation as each tool's `execute`, so the conversation's
 * tool loop, the same one ExecuTorch's session runs, drives it.
 */
async function runDeviceTool(name: string, args: Record<string, unknown>): Promise<string> {
  const turn = deviceTurn;
  if (!turn) return JSON.stringify({ message: 'This turn has ended.' });
  // A stop that landed while an earlier tool ran must not start new work.
  if (stopRequested) return JSON.stringify({ message: 'The user stopped this reply.' });

  // Deletes block on the reader's approval before any work starts, which is a
  // different state from the work itself. Everything else reads from the same
  // table the executor uses, so the indicator can never name a tool other
  // than the one running.
  useChatStore.setState({
    isToolCalling: true,
    isThinking: false,
    streamingContent: '',
    toolCallStatus: name.startsWith('delete_') ? 'Waiting for delete approval…' : toolStatus(name),
    toolCallName: name,
  });

  // The call itself, kept (hidden from the transcript) beside its result.
  db.insert(chatMessages)
    .values({
      id: uuid(),
      sessionId: turn.sessionId,
      role: 'assistant',
      content: TOOL_CALL_PREFIX + JSON.stringify([{ name, arguments: args }]),
      createdAt: now(),
    })
    .run();

  const ctx: ToolCallContext = { sessionId: turn.sessionId, bookId: turn.bookId, runtime: 'device' };
  let content: string;
  if (APPROVAL_REQUIRED_TOOLS.has(name)) {
    const approved = await useApprovalStore
      .getState()
      .requestApproval({ sessionId: turn.sessionId, toolName: name, input: args });
    content = approved
      ? JSON.stringify((await executeToolCall(name, args, ctx)).result)
      : JSON.stringify({ approved: false, message: 'User denied this action' });
  } else {
    const { result } = await executeToolCall(name, args, ctx);
    if (name === 'suggest_next_book' && Array.isArray(result)) {
      turn.suggestedBooks.push(...(result as BookCandidate[]));
    }
    // Sized to the room the conversation has left, not only the fixed device
    // ceiling (see `deviceToolResultBudget`). With no useful room it falls
    // back to the ceiling, and the window check on the next step stops the
    // turn. Same prose formatting the cloud path uses: raw JSON costs more
    // tokens and reads worse.
    const snapshot = device?.conversation.context();
    const room = snapshot
      ? remainingTokens(snapshot) - turn.committedTokens - estimateTokens(JSON.stringify(args))
      : Number.POSITIVE_INFINITY;
    const budget = deviceToolResultBudget(room, estimateTokens(name));
    content = formatToolResultForLLM(name, result, budget ?? TOOL_RESULT_TOKEN_BUDGET.device);
  }

  db.insert(chatMessages)
    .values({ id: uuid(), sessionId: turn.sessionId, role: 'tool', content, createdAt: now() })
    .run();
  turn.committedTokens += estimateTokens(name + content);
  return content;
}

/** Hands the conversation a tool whose work is {@link runDeviceTool}. */
function deviceTool(schema: SamwellToolSchema) {
  return { ...schema, execute: (args: Record<string, unknown>) => runDeviceTool(schema.function.name, args) };
}

/**
 * The open chat's on-device conversation, made on first use.
 *
 * @param excludeMessageId The message being sent right now, which is already
 * in the transcript and must not also be replayed ahead of itself.
 */
function deviceConversationFor(sessionId: string, excludeMessageId?: string): Conversation {
  const engine = getEngine();
  if (!engine) throw new Error('No model loaded');

  const generation = engineGeneration();
  // The loaded model's own format, not the chosen one's: the two differ for
  // as long as a newly chosen brain has not been woken.
  const { toolFormat } = engine.entry;
  const { inference } = useModelStore.getState();
  const toolsOn = inference.enableToolCalling && !!toolFormat;
  const thinkingOn = inference.enableThinking && !!engine.entry.thinking;
  if (
    device &&
    device.sessionId === sessionId &&
    device.generation === generation &&
    device.toolsOn === toolsOn &&
    device.thinkingOn === thinkingOn
  ) {
    return device.conversation;
  }
  dropDeviceConversation();

  // Chosen together, so the prompt never describes a tool the model lacks,
  // and a window too small for the schemas does not load them. The session's
  // context is counted in, since it shares the system turn with them.
  const context = deviceSessionContext();
  const { systemPrompt: persona, tools } = promptAndToolsFor(
    engine.contextTokens,
    toolsOn,
    context ? estimateTokens(context) : 0,
  );
  /*
   * The context goes in the system turn, where every catalogue template puts
   * instructions. It used to open the conversation as a user message, so the
   * reader's first message arrived as a second user turn in a row, and the
   * model answered the instructions instead: "Hi" got back a recital of them.
   */
  const systemPrompt = context ? `${persona}\n\n${context}` : persona;
  const conversation = createConversation({
    systemPrompt,
    tools: tools.map(deviceTool),
    toolFormat,
    maxToolTurns: MAX_DEVICE_STEPS,
    thinking: thinkingOn,
  });

  const baseline = baselineTokens(systemPrompt, tools);
  conversation.reseed(
    replaySeed(replayTokenBudget({ used: baseline, max: engine.contextTokens, baseline }), excludeMessageId),
  );
  device = { conversation, sessionId, generation, toolsOn, thinkingOn };
  return conversation;
}

/**
 * One turn, compacting first when the window asks for it.
 *
 * The only point where compacting is safe is a turn boundary: reseeding in the
 * middle of the tool loop would strand a call the model is waiting on.
 */
async function sendDeviceTurn(
  conversation: Conversation,
  content: string,
  hooks: TurnHooks,
  excludeMessageId: string,
): Promise<TurnResult> {
  try {
    return await conversation.sendMessage(content, hooks);
  } catch (err) {
    if (!(err instanceof ContextPressureError) || err.pressure !== 'compact') throw err;
    conversation.reseed(replaySeed(replayTokenBudget(err.snapshot), excludeMessageId));
    return conversation.sendMessage(content, hooks);
  }
}

/**
 * Why a turn cannot be sent right now, or null when it can. Used by
 * `sendMessage` as the floor under the composer (which is already disabled,
 * with the banner saying why: see `use-samwell-readiness`), and by
 * `resendMessage`, which has no composer and says it in a toast.
 */
function sendBlocked(): string | null {
  const { samwellMode, cloudBaseUrl } = useSettingsStore.getState();
  if (samwellMode === 'offline') return isEngineLoaded() ? null : 'Wake Samwell up to send it again.';
  if (!cloudBaseUrl) return 'Samwell Cloud is not set up in this build.';
  if (!onlineManager.isOnline()) return 'You are offline. Samwell Cloud needs a connection.';
  // A turn with nobody behind it has nothing to bill and is not sent. A guest
  // who bought a plan is somebody: an account is not the way to the cloud.
  if (!hasCloudIdentity()) return 'Choose a plan to send it again.';
  return null;
}

export const useChatStore = create<ChatStore>((set, get) => ({
  activeSession: null,
  messages: [],
  isGenerating: false,
  isThinking: false,
  isToolCalling: false,
  toolCallStatus: null, toolCallName: null,
  streamingContent: '',
  streamingActivity: null,
  thinkingContent: '',
  thinkingSeconds: null,
  lastStreamedMessageId: null,
  deviceLimit: null,
  titleRefreshing: false,
  queuedBehindTitle: false,

  async loadSessions() {
    // Reading only. Compass conversations live in the same two tables and are
    // listed by their own surface; mixing them would put a goal check-in in
    // the reading history, where it answers nobody's question.
    refreshChatSessions('reading');
  },

  async createSession({ bookId, title, contextText, passageText, thoughtText, contextLocator }) {
    const id = uuid();
    const ts = now();
    // Spoiler boundary: Samwell may only discuss what the user has read.
    const progress = bookId
      ? db
          .select({
            percentage: readingProgress.percentage,
            currentPage: readingProgress.currentPage,
            locator: readingProgress.locator,
          })
          .from(readingProgress)
          .where(eq(readingProgress.bookId, bookId))
          .get()
      : undefined;
    const readPct = progress ? Math.round(progress.percentage * 100) : null;
    // A blog post or a podcast transcript is a book row too, but neither has a
    // plot to spoil, and the boundary's wording is about books.
    const bookKind = bookId ? db.select({ kind: books.kind }).from(books).where(eq(books.id, bookId)).get()?.kind : undefined;
    const isArticle = bookKind === 'article';
    const isEpisode = bookKind === 'episode';
    const boundaryLine =
      readPct !== null && !isArticle && !isEpisode
        ? `The user has read ${readPct}% of this book${
            progress?.currentPage ? ` (up to page ${progress.currentPage})` : ''
          }. Hard rule: never reveal, discuss, or hint at plot events, characters, or ideas that appear beyond that point, not from the book text and not from your own knowledge of the book. If asked about later content, say you will discuss it once they have read that far.`
        : null;

    db.insert(chatSessions)
      .values({
        id,
        bookId: bookId ?? null,
        kind: 'reading',
        title,
        contextText: contextText ?? null,
        contextLocator: contextLocator ?? null,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();
    dropProposal();

    // Persist the system message so history is always complete when reloading
    if (thoughtText) {
      // The user's own words, not a passage from something they read.
      db.insert(chatMessages)
        .values({
          id: uuid(),
          sessionId: id,
          role: 'system',
          content:
            `The user wrote down this thought of their own:\n\n${thoughtText}\n\n` +
            'Help them think it through: what it means, where it holds and where it does not, and how it connects to what they read. Be concise and insightful.',
          createdAt: ts,
        })
        .run();
    } else if (contextText || passageText) {
      const bookRow = bookId
        ? db.select({ title: books.title, author: books.author }).from(books).where(eq(books.id, bookId)).get()
        : null;

      const bookLine = bookRow
        ? `You are discussing "${bookRow.title}" by ${bookRow.author}. `
        : '';

      // When the user highlighted a specific passage, keep the surrounding
      // chapter text as background but tell the model to focus on the passage
      // itself — otherwise it treats the whole preceding chapter as equally
      // relevant and loses track of what the user actually selected.
      const backgroundSection = contextText
        ? `Here is the context leading up to a passage the user highlighted:\n\n${contextText}\n\n`
        : '';

      const systemContent = passageText
        ? `${bookLine}${backgroundSection}` +
          `The user specifically highlighted this passage. Focus your answers on it${contextText ? ', using the context above only as background' : ''}:\n\n${passageText}\n\n` +
          'Answer questions about the highlighted passage, provide analysis, and discuss themes. Be concise and insightful.' +
          (boundaryLine ? `\n\n${boundaryLine}` : '')
        : `${bookLine}The user is reading the following passage:\n\n${contextText}\n\n` +
          'Answer questions about it, provide analysis, and discuss themes. Be concise and insightful.' +
          (boundaryLine ? `\n\n${boundaryLine}` : '');

      db.insert(chatMessages)
        .values({
          id: uuid(),
          sessionId: id,
          role: 'system',
          content: systemContent,
          createdAt: ts,
        })
        .run();
    } else if (bookId) {
      const bookRow = db
        .select({ title: books.title, author: books.author, filePath: books.filePath })
        .from(books)
        .where(eq(books.id, bookId))
        .get();

      const episodePrompt = bookRow && isEpisode ? await episodeChatGrounding(bookId) : null;
      if (episodePrompt) {
        // An episode is grounded in its whole transcript, its chapters and
        // where the listener is (`services/podcasts/transcript/episode-chat.ts`).
        db.insert(chatMessages)
          .values({ id: uuid(), sessionId: id, role: 'system', content: episodePrompt, createdAt: ts })
          .run();
      } else if (bookRow && isArticle) {
        // A post is grounded in the whole post, from the top. Not one its
        // publisher keeps from cloud AI: the chat may go to the cloud later,
        // and on the phone his reading tools can still open it.
        const text = bookRow.filePath && !isCloudBarred(bookId) ? await articleText(bookRow.filePath) : null;
        db.insert(chatMessages)
          .values({
            id: uuid(),
            sessionId: id,
            role: 'system',
            content: articleChatPrompt(bookRow.title, bookRow.author, text),
            createdAt: ts,
          })
          .run();
      } else if (bookRow) {
        // Ground book-level chats in the text the user has actually read,
        // sliced up to their current position — not the model's own memory
        // of the book.
        let readExcerpt = '';
        if (progress?.locator && bookRow.filePath) {
          try {
            const readText = await extractChapterTextToLocator(
              bookRow.filePath,
              JSON.parse(progress.locator),
            );
            if (readText.trim().length > 0) {
              readExcerpt = `\n\nFor grounding, this is the text the user most recently read, ending at their current position:\n"…${readText.trim()}"`;
            }
          } catch {
            // Fall back to metadata-only context.
          }
        }

        db.insert(chatMessages)
          .values({
            id: uuid(),
            sessionId: id,
            role: 'system',
            content:
              `You are talking with them about "${bookRow.title}" by ${bookRow.author}. Help them understand it, question it, and apply it to what they are working on.` +
              readExcerpt +
              (boundaryLine ? `\n\n${boundaryLine}` : ''),
            createdAt: ts,
          })
          .run();
      }
    }
    // No book context stores nothing: who Samwell is comes from his own
    // prompt on either engine. See LEGACY_BASE_IDENTITY.

    await get().loadSessions();
    return id;
  },

  async openSession(id) {
    // "Allow for this session" must not leak into the next chat thread.
    useApprovalStore.getState().resetSessionAllowed();

    // Opening a conversation while a reply is still arriving used to leave
    // that reply in flight. Two things went wrong with it. The generation
    // flags carried over, so the chat you opened showed a disabled composer
    // and an activity line describing work being done for the chat you just
    // left. And when the reply finally landed it appended to whatever
    // `messages` was current by then — the answer to a question asked in one
    // chat was pushed into a different chat's transcript, and stayed there
    // until that chat was reopened from the database.
    //
    // The reply was never going to survive this call regardless: the chat it
    // belonged to gives up the model below. So stopping it is not a new
    // policy, only an honest one.
    // It runs before `activeSession` moves because `stopGeneration` cancels
    // the pending approval for whichever session the store currently names,
    // which has to still be the one being left.
    if (get().isGenerating) {
      get().stopGeneration();
    }
    dropProposal();

    const session = cachedChatSessions('reading').find((s) => s.id === id) ?? null;
    // The one reader of a transcript, so a reply's trail and sources come back with it.
    const messages = readMessages(id);

    set({
      activeSession: session,
      messages,
      streamingContent: '',
      streamingActivity: null,
      thinkingContent: '',
      thinkingSeconds: null,
      lastStreamedMessageId: null,
      // Cleared with the transcript, not left over from the previous chat.
      isGenerating: false,
      isThinking: false,
      isToolCalling: false,
      toolCallStatus: null,
      toolCallName: null,
      // The incoming conversation is assessed on its own first turn. Keeping
      // the previous chat's context limit here left Switch to chat blocked
      // even after that chat's conversation was gone.
      deviceLimit: null,
    });

    // The chat being left gives up its conversation; the one opened makes its
    // own on its first turn, rebuilt from the transcript loaded above.
    dropDeviceConversation();
    scheduleBackgroundTitles();
  },

  async sendMessage(content, id, images) {
    const { activeSession } = get();
    if (!activeSession) return;

    // Captured before the user message is added below — this is only true
    // for the very first turn of a bookless session, which is when a quick
    // AI title is worth generating.
    const isFirstRealMessage = !activeSession.bookId && realMessageCount(get().messages) === 0;

    const { samwellMode, cloudBaseUrl, depth } = useSettingsStore.getState();
    if (sendBlocked()) return;
    dropProposal();

    const messageId = id ?? uuid();
    let photos: ChatImage[] | undefined;
    try {
      // Moved out of the cache and into the chat, so reopening it shows them.
      photos = images?.length ? keepChatImages(activeSession.id, messageId, images) : undefined;
    } catch (err) {
      reportHandled('samwell.keep_photos', err);
      showToast({ key: 'photos', message: 'Your photos could not be saved. Add them again.' });
      useSamwellSessionStore.getState().set({ draft: content });
      return;
    }
    const userMsg: ChatMessage = {
      id: messageId,
      sessionId: activeSession.id,
      role: 'user',
      content,
      createdAt: now(),
      // Which engine hears it decides whether the journal may ever read it:
      // only cloud turns are sent to be written up (see `chat_messages.via`).
      via: samwellMode === 'cloud' ? 'cloud' : 'device',
      images: photos,
    };

    db.insert(chatMessages).values(messageRow(userMsg)).run();
    set((s) => ({
      messages: [...s.messages, userMsg],
      streamingContent: '',
      streamingActivity: null,
      thinkingContent: '',
      thinkingSeconds: null,
      lastStreamedMessageId: null,
      isGenerating: true,
      isThinking: false, // Start with "Processing…"; SDK empty callback triggers "Thinking…"
      deviceLimit: null,
      queuedBehindTitle: samwellMode === 'offline' && errandRunning(),
    }));
    stopRequested = false;

    if (samwellMode === 'cloud') {
      let finalContent = '';
      let brain: SamwellBrain | null = null;
      let failed = false;
      const metric = startReplyMetric('cloud', ROUTER_MODEL);
      cloudAbort = new AbortController();
      try {
        const spoken = get().messages.filter((m) => m.id !== userMsg.id && !isLegacyIdentity(m));
        const barred = activeSession.bookId != null && isCloudBarred(activeSession.bookId);
        const history = barred ? withoutBarredGrounding(spoken, `This chat is about a blog post. ${CLOUD_BARRED}`) : spoken;
        finalContent = await sendCloudChatTurn({
          baseUrl: cloudBaseUrl,
          sessionId: activeSession.id,
          bookId: activeSession.bookId,
          depth,
          // Reading and goals in one conversation. A server from before the
          // merge reads this as reading chat, which is what this was.
          mode: 'samwell',
          history,
          content,
          images: userMsg.images,
          signal: cloudAbort.signal,
          onStreamingContent: (streamed) => {
            metric.text();
            set({
              isThinking: false,
              isToolCalling: false,
              toolCallStatus: null, toolCallName: null,
              streamingContent: streamed,
            });
          },
          // The same field the on-device path fills from `result.thinkingText`,
          // so one trace slot serves both engines. Live here rather than at the
          // end, because on cloud the thinking IS the wait.
          onThinkingContent: (trace) => set({ isThinking: true, thinkingContent: trace }),
          // Measured server-side from the first reasoning delta, so the folded
          // "Thought for 3 minutes" row is the wait the reader actually sat
          // through rather than a guess.
          onThinkingDone: (seconds) => set({ thinkingSeconds: seconds }),
          onToolStatus: (status, name) => {
            if (status !== null) metric.tool();
            set(() => ({
              isToolCalling: status !== null,
              toolCallStatus: status,
              toolCallName: name,
              // Thinking pauses while a tool runs. Clearing the flag on the
              // way OUT too turned the gap between a tool finishing and the
              // model thinking again into a false "Processing…" blink —
              // resuming is the reasoning stream's own job.
              //
              // The narration is NOT cleared, and since `assistantTextSinceUser`
              // now joins every assistant message in the turn rather than
              // reading only the last one, the text it holds is a prefix of
              // what arrives next. So the bubble grows through a tool call
              // instead of being replaced by the continuation.
              ...(status !== null ? { isThinking: false } : {}),
            }));
          },
          /*
           * The balance rides in on the stream, so there is no second HTTP
           * call to make. This used to fire a whole authenticated round trip
           * after every message to fetch a number the metered route had
           * already sent in a chunk before it finished.
           */
          onCredits: (credits) => {
            useSubscriptionStore.getState().applyCreditsFromTurn(credits);
          },
          onBrain: (served) => {
            brain = served;
          },
          onActivity: (activity) => set({ streamingActivity: activity }),
          // Carrying on is the reader's next message, in the chat it paused in.
          onPaused: (reason) =>
            sayTurnPaused(reason, () => {
              // Never over a turn already running: the toast stays up while
              // the reader writes something else, and a second turn would
              // race the first and leave stop holding only one of them.
              if (get().activeSession?.id === activeSession.id && !get().isGenerating) {
                void get().sendMessage(KEEP_GOING_MESSAGE);
              }
            }),
        });
      } catch (err) {
        // In a toast, not a bubble written into the transcript: a failure is
        // not something Samwell said. Nothing is saved, and the reader's
        // message stays to be sent again.
        failed = true;
        sayCloudTurnFailed(err);
      } finally {
        cloudAbort = null;
        // A reply cut off, by stop or by the network, is charged for what was
        // written once the server has learned what that came to, which is after
        // its stream has closed.
        if (stopRequested || failed) {
          for (const ms of CUT_OFF_SETTLE_MS) setTimeout(() => void useSubscriptionStore.getState().refresh(), ms);
        }
        metric.end(replyOutcome(stopRequested, finalContent.length), finalContent.length);
      }

      if (finalContent.length > 0) {
        const assistantMsg: ChatMessage = {
          id: uuid(),
          sessionId: activeSession.id,
          role: 'assistant',
          content: finalContent,
          createdAt: now(),
          via: 'cloud',
          // What he did and thought on the way to it, and which brain he used,
          // kept with what he said.
          activity: withBrain(
            withThought(settleActivity(get().streamingActivity), get().thinkingContent, get().thinkingSeconds),
            brain,
          ),
        };
        db.insert(chatMessages).values(messageRow(assistantMsg)).run();

        db.update(chatSessions)
          .set({ updatedAt: now() })
          .where(eq(chatSessions.id, activeSession.id))
          .run();

        set((s) => ({
          messages: [...s.messages, assistantMsg],
          streamingContent: '',
          streamingActivity: null,
          // Already on screen as the streaming bubble — don't let the
          // transcript play its arrival.
          lastStreamedMessageId: assistantMsg.id,
          isThinking: false,
          isToolCalling: false,
          toolCallStatus: null, toolCallName: null,
          isGenerating: false,
        }));
      } else {
        set({ streamingContent: '', streamingActivity: null, isThinking: false, isToolCalling: false, toolCallStatus: null, toolCallName: null, isGenerating: false });
      }

      if (isFirstRealMessage) {
        // Cloud titling is an independent, stateless HTTP call — no shared
        // engine to race, so this doesn't need to block the turn.
        void get().maybeTitleFirstMessage(activeSession.id, content || 'Shared a photo', finalContent);
      }

      await get().loadSessions();
      return;
    }

    // From the press, so a wait behind a background title counts: it is a
    // wait the reader sat through.
    const metric = startReplyMetric('device', getEngine()?.entry.id);
    // A chat being named in the background finishes first, and nothing else
    // starts after it: the reader's message goes next.
    await finishBackgroundTitle();
    set({ queuedBehindTitle: false });
    // A rename from the history sheet may be using the model. The engine
    // queues the two anyway; waiting here keeps the composer's state honest.
    await get().waitForRetitle();

    // Stopped while it waited. The conversation clears a stop when its turn
    // starts, so it would otherwise have gone ahead as if never stopped.
    if (stopRequested) {
      set({ isThinking: false, isGenerating: false });
      await get().loadSessions();
      return;
    }

    let finalContent = '';
    // Left `finalContent` empty deliberately when set, so this falls through
    // the same "nothing to save" path below as an aborted generation already
    // does, rather than needing its own branch.
    let limitReached: DeviceLimit | null = null;

    /*
     * The stream is split as it arrives rather than trusted to be clean.
     *
     * On-device there is one token channel: reasoning and answer come back
     * interleaved, and a tool call arrives token by token like prose. The
     * model's own format hides a call on its way to being parsed, and the
     * `<think>` split is model-agnostic, which is what a catalogue of brains
     * that reason differently needs.
     *
     * The writer keeps the two channels apart the way the cloud path's two
     * callbacks do, so both surfaces move the same way.
     */
    const stream = onDeviceStreamWriter();
    const format = getEngine()?.entry.toolFormat;
    let lastShown = { text: '', step: -1 };
    const hooks: TurnHooks = {
      onText: (text, step) => {
        const shown = format ? format.visible(text) : text;
        // A tool call streams dozens of tokens that are all hidden. Each one
        // would otherwise re-split the text and write the store unchanged.
        if (!shown || (shown === lastShown.text && step === lastShown.step)) return;
        lastShown = { text: shown, step };
        metric.text();
        stream.push(shown);
      },
    };

    deviceTurn = {
      sessionId: activeSession.id,
      bookId: activeSession.bookId,
      suggestedBooks: [],
      committedTokens: 0,
    };
    const suggestedBooks = deviceTurn.suggestedBooks;

    try {
      const conversation = deviceConversationFor(activeSession.id, userMsg.id);
      // Left on disk for the length of the turn: if Android kills the app for
      // memory partway, the next wake can say that it happened.
      const brain = getEngine()?.entry.id;
      if (brain) markRunStarted(brain);
      // Gemma cannot see: a photo sent in the cloud and tried again here is a line saying so.
      const turn = await sendDeviceTurn(conversation, spokenContent(userMsg), hooks, userMsg.id);
      metric.tools(turn.messages.filter((m) => m.role === 'tool').length);

      // A reply that ran out while still reasoning never crossed back, so the
      // clock is closed here rather than left running into the next turn.
      stream.finish();
      const last = turn.messages[turn.messages.length - 1];
      const reply = last?.role === 'assistant' && typeof last.content === 'string' ? last.content : '';
      // Whatever the stream showed, the bubble gets only the answer.
      const split = splitThinking(format ? format.visible(reply) : reply);
      if (split.thinking) set({ thinkingContent: split.thinking.trim() });
      finalContent = repairRefMarkers(
        ensureBookMarkers(split.visible.trim(), suggestedBooks),
        refsShownIn(activeSession.id),
      );
      // Out of steps while the model was still calling tools, not answering:
      // there is no reply, which would otherwise silently show nothing at all.
      if (!finalContent && turn.finishReason === 'maxToolTurns') {
        finalContent = "Samwell got stuck calling tools repeatedly and couldn't finish. Try rephrasing.";
      }
    } catch (err) {
      // `full` before the turn, or the window running out inside it. Either
      // way compaction could not make room, so the reader is told.
      if (err instanceof ContextPressureError || isContextOverflow(err)) {
        limitReached = 'context';
      } else {
        console.error('[Samwell] Generation error:', err);
        reportHandled('samwell.device_turn', err);
      }
      // The model went away under the turn (a reload that failed): the store
      // is told, so the wake banner says so instead of sends doing nothing.
      if (!isEngineLoaded() && useModelStore.getState().isLoaded) {
        void useModelStore.getState().releaseContext();
      }
      // Aborted or error — use whatever streamed so far
      finalContent = get().streamingContent.trim();
    } finally {
      deviceTurn = null;
      markRunFinished();
      metric.end(replyOutcome(stopRequested, finalContent.length, limitReached !== null), finalContent.length);
    }

    if (limitReached) {
      if (__DEV__) {
        console.log('[Chat] Device limit:', limitReached, JSON.stringify(device?.conversation.context()));
      }
      set({ deviceLimit: limitReached });
    }

    if (finalContent.length > 0) {
      const assistantMsg: ChatMessage = {
        id: uuid(),
        sessionId: activeSession.id,
        role: 'assistant',
        content: finalContent,
        createdAt: now(),
        // What he thought on the way to it, kept with what he said.
        activity: withThought(null, get().thinkingContent, get().thinkingSeconds),
      };
      db.insert(chatMessages).values(messageRow(assistantMsg)).run();

      db.update(chatSessions)
        .set({ updatedAt: now() })
        .where(eq(chatSessions.id, activeSession.id))
        .run();

      set((s) => ({
        messages: [...s.messages, assistantMsg],
        streamingContent: '',
        // Already on screen as the streaming bubble — don't let the transcript
        // play its arrival.
        lastStreamedMessageId: assistantMsg.id,
        isThinking: false,
        isToolCalling: false,
        toolCallStatus: null, toolCallName: null,
      }));

      // No title here: on device the chat is named once it is left
      // (`scheduleBackgroundTitles`), so the next message is not held up.
      set({ isGenerating: false });
    } else {
      set({ streamingContent: '', isThinking: false, isToolCalling: false, toolCallStatus: null, toolCallName: null, isGenerating: false });
    }

    await get().loadSessions();
  },

  async resendMessage(id) {
    const { activeSession, isGenerating, messages } = get();
    if (!activeSession || isGenerating) return;
    const message = messages.find((m) => m.id === id && m.role === 'user');
    if (!message) return;
    // Checked before the message is taken out, so a resend that cannot go
    // never loses it.
    const blocked = sendBlocked();
    if (blocked) {
      showToast({ key: 'resend', message: blocked });
      return;
    }
    removeMessage(id);
    set((s) => ({ messages: s.messages.filter((m) => m.id !== id) }));
    // The on-device conversation may still hold the turn that failed; it is
    // built again from the transcript, which no longer has it.
    dropDeviceConversation();
    await get().sendMessage(message.content, id, message.images);
  },

  stopGeneration() {
    // On-device: stop the local engine. On cloud: abort the HTTP turn — the
    // stop button used to be inert there, so a cloud reply could not be
    // called off at all.
    stopRequested = true;
    // Stops between tool rounds too, not only mid-generation. ExecuTorch
    // clears a stop when the next generation starts, so unlike LiteRT's it
    // does not stick to the conversation and nothing has to be rebuilt.
    device?.conversation.stop();
    cloudAbort?.abort();
    // A pending approval dialog would otherwise keep waiting for a tap that
    // will never come once generation is stopped. No-op if nothing pending
    // for the currently active session.
    const sessionId = get().activeSession?.id;
    if (sessionId) {
      useApprovalStore.getState().respond(sessionId, false);
    }
  },

  clearDeviceLimit() {
    set({ deviceLimit: null });
  },

  async deleteSession(id) {
    removeSession(id);
    if (device?.sessionId === id) dropDeviceConversation();
    // Any approval still awaiting a response for this session would otherwise
    // leak an unresolved promise once the session it belongs to is gone.
    useApprovalStore.getState().clearSession(id);
    updateCachedChatSessions('reading', (sessions) => sessions.filter((sess) => sess.id !== id));
    if (get().activeSession?.id === id) dropProposal();
    set((s) => ({
      activeSession: s.activeSession?.id === id ? null : s.activeSession,
      messages: s.activeSession?.id === id ? [] : s.messages,
    }));
  },

  async updateSessionTitle(id, title) {
    renameSession(id, title);
    updateCachedChatSessions('reading', (sessions) =>
      sessions.map((sess) => (sess.id === id ? { ...sess, title } : sess)),
    );
    set((s) => ({
      activeSession:
        s.activeSession?.id === id ? { ...s.activeSession, title } : s.activeSession,
    }));
  },

  async maybeTitleFirstMessage(sessionId, userText, assistantText) {
    try {
      const conversation = assistantText
        ? `User: ${userText}\nSamwell: ${assistantText}`
        : `User: ${userText}`;
      const title = await suggestChatTitle(conversation);
      if (title) {
        await get().updateSessionTitle(sessionId, title);
      }
    } catch (err) {
      // Best-effort — a failed auto-title just leaves "New chat" in place.
      console.warn('[Chat] Could not auto-title session:', err);
    }
  },

  async retitleSession(id) {
    /*
     * Asked for, never offered.
     *
     * A rename used to be raised on the way out of a conversation: a toast
     * asking offline, a silent call on cloud. Leaving is something the reader
     * does all day, and a question every time, whether or not anything had
     * been said since, was noise. The first title still arrives on its own
     * after the opening exchange (`maybeTitleFirstMessage`). Every rename after
     * that is a swipe on the chat's row, so it only happens when wanted.
     */
    if (titleRefineInFlight) throw new RetitleError('Samwell is already renaming a chat.');

    const session = cachedChatSessions('reading').find((s) => s.id === id);
    if (!session) throw new RetitleError('That chat is no longer there.');
    // Book chats are named after their book, which is how they are found.
    if (session.bookId) throw new RetitleError('Chats about a book keep its name.');

    // From the database, not the store: the chat being renamed is usually not
    // the one on screen.
    const conversation = conversationForTitle(readMessages(id));
    if (!conversation) throw new RetitleError('There is nothing in this chat to name it from yet.');

    const onDevice = useSettingsStore.getState().samwellMode !== 'cloud';
    if (onDevice) {
      if (!isEngineLoaded()) {
        throw new RetitleError('Wake Samwell up to rename chats on your device.');
      }
      // On device a title is a generation on the one local model, and would
      // wait behind the reply in flight for as long as it takes.
      if (get().isGenerating) {
        throw new RetitleError('Samwell is still replying. Try again when he is done.');
      }
    }

    set({ titleRefreshing: true });
    const run = (async () => {
      try {
        const title = await suggestChatTitle(conversation);
        if (!title) throw new Error('No title came back.');
        // The same name back is still an answer to what was asked.
        if (title !== session.title) await get().updateSessionTitle(id, title);
        return title;
      } finally {
        set({ titleRefreshing: false });
        titleRefineInFlight = null;
      }
    })();
    titleRefineInFlight = run;
    titleRefineOnEngine = onDevice;
    return run;
  },

  async waitForRetitle() {
    if (titleRefineInFlight && titleRefineOnEngine) {
      await titleRefineInFlight.catch(() => null);
    }
  },
}));

/*
 * A reply on device cannot outlive the model answering it.
 *
 * When the model goes to sleep mid-reply (put to sleep from Settings, another
 * brain chosen, released for memory), the wake banner comes back at once,
 * but the turn's own state only cleared when its generation came back, and
 * one cut off by the model going away may never come back. The reader then
 * saw "Processing…" under a banner saying Samwell was asleep. So the turn is
 * stopped and its status cleared the moment the model is no longer loaded;
 * if the generation does come back later, it only saves what it had.
 */
useModelStore.subscribe((state, previous) => {
  if (!previous.isLoaded || state.isLoaded) return;
  const chat = useChatStore.getState();
  if (!chat.isGenerating || useSettingsStore.getState().samwellMode === 'cloud') return;
  chat.stopGeneration();
  useChatStore.setState({
    isGenerating: false,
    isThinking: false,
    isToolCalling: false,
    toolCallStatus: null,
    toolCallName: null,
    titleRefreshing: false,
    queuedBehindTitle: false,
  });
});
