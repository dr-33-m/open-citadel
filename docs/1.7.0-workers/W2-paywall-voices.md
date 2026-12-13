# Worker W2: the Maester-first paywall, and every voice on every plan

You are one of several Orca workers building Open Citadel 1.7.0 in parallel.
Read, in order: `CLAUDE.md`, `DESIGN.md`, `V1.7-PLAN.md` (all of it, then
section 1's Voices and Paywall closely), and
`docs/1.7.0-research/5-paywall.md` (design A, its copy for every reader state,
and its file list). Section 10 of `docs/1.7.0-research/1-router.md` covers the
voice gates. **Load the `open-citadel-design` and `open-citadel-structure`
skills before writing any UI.** Where documents disagree, `V1.7-PLAN.md` wins.

## The change

1. **Paywall design A.** The sheet sells Maester alone; a quiet MORE NEURONS
   row opens a second view in the same sheet with the three sizes (Grand
   Maester "4× Maester", Archmaester "12× Maester"); the carousel and its
   pieces are deleted. Every entry point (5-paywall.md lists them: the plans
   sheet hosts, the Settings plan picker, the manage sheet's change view)
   uses the new pieces. The reader-state table in 5-paywall.md §1 is the copy
   and behaviour spec: first-time buyer, Maester low or out (opens on the
   sizes with Grand Maester chosen), Grand Maester, insider grant, slow
   offering, failed offering. The router line is **"He picks the best brain
   for each message."**; the trust line under the card is **"None of his
   brains keep what you send."**; the longer pitch goes in the info sheet
   ("Samwell has the world's best brains at his disposal..."); never "all the
   brains in the world". Put the per-state copy in a pure, tested
   `utils/plan-offer-copy.ts`.
2. **No per-plan brain lists anywhere in billing.** Plans differ only in
   neurons: card ticks, info sheet, spend panes and plan facts show how far a
   month goes (messages as a range, voice hours), not which brains. The brain
   picker itself, in chat and settings, belongs to worker W1: do not touch it.
3. **Every voice on every plan.** Voice pickers stay. Remove the plan gates:
   `minPlan` in `packages/samwell-shared/src/voices.ts` and everything that
   reads it, the server's `plan_required` 403 in `server/src/tts.ts` and
   `voice-figures.ts`, and the app's locked voice boxes
   (`tts/utils/cloud-voice-cards.ts`, `use-cloud-voice-pane.ts`,
   `cloud-voices.ts`, `audiobook/utils/book-voice.ts`,
   `cloud-failure.ts`'s `plan_required` case). Production gating lives in the
   `min_plan` column (`server/src/voice-catalog.ts`): write the migration or
   startup step that opens every row, so deploying the server opens them, and
   do not run anything against production. Each voice shows the hours the
   reader's own plan buys (`listeningHours`), before they pick.
4. **The upgrade moment.** The credit meter gets a MORE NEURONS action at the
   existing low share; a chat turn refused for lack of neurons (402 in
   `src/services/cloud-chat.ts`) says Neurons, not "AI Credits", and offers
   more. Show the offer at most once per period, dismissed with NOT NOW. Edit
   only that copy and offer in `cloud-chat.ts`: worker G2 is migrating the
   rest of the file.
5. **Check the grant on upgrade.** Read `server/src/billing-webhook.ts` and the
   ledger: does an upgrade (RevenueCat `PRODUCT_CHANGE`) grant the new plan's
   neurons at once? If yes, the copy may say "adds more today". If no, use
   copy that is true and report it; do not change the grant logic.
6. **Copy elsewhere:** `concierge-sign-in-sheet.tsx` names a plan ("Grand
   Maester Samwell runs in the cloud"); the Samwell walls; release notes come
   later, not from you.

## What you may edit

`src/features/billing/`, `src/features/tts/`, `src/features/audiobook/utils/book-voice.ts`,
`src/features/reader/hooks/use-cloud-voice-failure.ts`,
`src/features/onboarding/components/concierge-sign-in-sheet.tsx`,
`src/features/samwell/components/samwell-sheets.tsx` (wall lines only),
`src/features/chat/hooks/use-samwell-status.ts` (wall lines only),
`src/features/settings/components/cloud-panel.tsx` (plan subtitles only, not
the brain row), `src/services/cloud-chat.ts` (the 402 copy and offer only),
`src/services/billing-plans.ts`, `src/stores/subscription.ts`,
`packages/samwell-shared/src/voices.ts` and `billing.ts` (voice gating and
comments only), `server/src/tts.ts`, `server/src/voice-catalog.ts`,
`server/src/voice-figures.ts`, their tests. Not yours: anything about chat
brains or routing (W1), `package.json` and native config (G1), the TanStack
migration (G2).

## Constraints

- Copy: plain English, **no em dashes in user-facing copy**, Samwell is "he".
- A failure is a toast with a `key`, never red text on the screen.
- Headers never scroll; every scrollable gets a scroll fade; icons from
  `@/components/icons`; Reanimated for motion; subscribe to stores narrowly.
- Apple 3.1.2: price, renewal terms and the legal links always on screen with
  the purchase button (pinned footer).
- Do not push, deploy, publish or open a PR. Commit on your own branch; the
  coordinator merges.

## Evidence that it is done

- `pnpm exec tsc --noEmit`, `pnpm exec vitest run`, `pnpm exec eslint` on every
  changed path, clean.
- Tests for `plan-offer-copy.ts` (every reader state) and the voice ungating
  (shared and server).
- If an Android emulator or device is reachable, screenshots of the main view,
  the sizes view, a Maester-low opening and the failed offering. If not, say
  so.

## Report

Your `worker_done` report lists: each commit; the files deleted; the answer to
step 5; screenshots or why there are none; and the device checks for the owner
(each reader state, a purchase and an upgrade in the RevenueCat test store,
the voice picker's hours on each plan).
