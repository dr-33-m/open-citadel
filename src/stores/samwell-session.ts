import { create } from 'zustand';
import type { CompassCheckinDraft, GoalProposal } from 'samwell-shared';

import type { BookKind } from '@/db/schema';
import type { ChatImage } from '@/utils/chat-image';

/**
 * What the current Compass conversation has proposed, if anything.
 *
 * `applied` marks a card already approved. It stays in the transcript, done,
 * rather than vanishing: Samwell's line under it ("it's on screen for you to
 * approve") would otherwise point at nothing.
 */
export type CompassDraft =
  | { kind: 'plan'; proposal: GoalProposal; applied?: boolean }
  | { kind: 'checkin'; draft: CompassCheckinDraft; applied?: boolean }
  | null;

type SamwellSessionStore = {
  /** What is typed but not yet sent. */
  draft: string;
  /** The photos waiting to go with it, and whether more are being readied. */
  photos: ChatImage[];
  addingPhotos: boolean;
  /** The book, or blog post, a not-yet-created chat will be grounded in. */
  pendingBook: { id: string; title: string; kind: BookKind } | null;

  /** The goal or check-in card the conversation has reached, if any. */
  compassDraft: CompassDraft;
  /**
   * The user asked to work on the draft some more.
   *
   * This does NOT dismiss the card — that is the whole reason the old REFINE
   * button never worked. It stays on screen while they type their objection,
   * so they can see what they are arguing with. The next send clears it.
   */
  refining: boolean;

  /**
   * Cards swiped past with "not now", for this session only.
   *
   * Deliberately not a row. "Not now" is not data: the user did not tell us
   * anything happened, only that they did not want to answer yet, and writing
   * that down would put it in the consistency maths where it does not belong.
   * It comes back tomorrow, and it comes back if they reopen the deck after a
   * relaunch, which is the honest behaviour.
   */
  skippedTrackableIds: string[];

  /**
   * A chat opened from another screen is on its way: the page shows the
   * transcript's skeleton rather than the chat that was there before, until
   * it has been read (`showChatAfterLeaving`).
   */
  opening: boolean;

  set: (patch: Partial<SamwellSessionStore>) => void;
};

/**
 * The Samwell screen's own in-progress state, held outside the component.
 *
 * The screen used to be a tab, and a tab stays mounted whatever else the user
 * looks at. It is a pushed screen now, so leaving it — by the back button, by
 * the swipe, or by opening a book from a recommendation — unmounts it, and
 * anything held in `useState` there would go with it. Most of what the screen
 * shows already lives in a store (`useChatStore`, `useCompassStore`); this is
 * the rest: the composer's text, the picked
 * book, the proposal on screen, and which trackables were waved off today.
 * Transcripts are not here: they persist as chat sessions.
 *
 * Deliberately not persisted to disk. This survives navigation, not a
 * relaunch.
 */
export const useSamwellSessionStore = create<SamwellSessionStore>((set) => ({
  draft: '',
  photos: [],
  addingPhotos: false,
  pendingBook: null,
  compassDraft: null,
  refining: false,
  skippedTrackableIds: [],
  opening: false,

  set: (patch) => set(patch),
}));
