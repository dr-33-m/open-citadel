# G2 report: AI groundwork

Branch `dr-33-m/g2-ai-groundwork`. Done and committed; nothing pushed or
deployed. W2 (`d7e888b`) is merged in, with no conflicts.

## Commits

| Commit | What |
|---|---|
| `84c9264` | Server engine and security: Node 26, pnpm 10.34.9 in the Dockerfile, TypeScript 6, hono, node-server, zod, jose, tsx, libsql 0.18.0 |
| `41472c8` | TanStack AI 1.x on the server; the `@openrouter/sdk` patch dropped |
| `f503df7` | Merge of W2 |
| `e0e00f6` | TanStack AI 1.x in the app |
| `d72e9dc` | `/chat/http` split into `server/src/chat/` |
| `a8475a8` | 8 MB body limit, image token estimate, release step in `V1.7-PLAN.md` |

The app does not build between `41472c8` and `e0e00f6`.

## `server/src/chat/`

| File | Purpose | Lines |
|---|---|---|
| `route.ts` | Wires one turn, in order | 182 |
| `request.ts` | Reads and checks the request, and the body limit | 104 |
| `model-request.ts` | Picks the model; builds everything passed to `openRouterText` and `modelOptions` (**W1**) | 167 |
| `tools.ts` | The one list of server and device tools (**W4** appends here) | 72 |
| `prompts.ts` | The persona for each mode | 73 |
| `admission.ts` | Money checks before a turn, and the credit hold | 178 |
| `metering.ts` | `meterStream` and the settle | 210 |
| `context.ts` | Compaction setup, shared with onboarding | 85 |
| `turn-state.ts` | In-memory turn counts and their sweeper | 35 |
| `disconnect.ts` | Aborts the run when the reader leaves | 28 |

`server/src/index.ts` went from 1,463 lines to about 410. `one-run.ts` and
`run-request.ts` sit beside it because onboarding uses them too.

## Bundle (Android, same app code either side of the TanStack bump)

| | Metro modules | Minified JS | Hermes bytecode |
|---|---|---|---|
| Before | 5,309 | 11,051,440 B | 15,979,009 B |
| After | 5,393 (+84) | 11,503,515 B (+452 KB, +4.1%) | 16,706,981 B (+728 KB, +4.6%) |

`@tanstack/ai` went from 11 modules to 51, `ai-client` from 17 to 28, and zod
(4.4.3 to 4.6.7) from 79 to 95. `@cfworker/json-schema` is not bundled.

## Evidence

- `vitest run`: 2,091 pass, 1 fails. `tsc --noEmit`: 2 errors. `eslint`: 103
  errors. All three are the baseline from before this work; `server/`,
  `packages/` and `src/services/` lint clean. `pnpm server:build` is clean.
- Whole app turns against the server's real chat pipeline with a fake model
  (`src/services/__tests__/cloud-turn.test.ts`): approve, deny, stop at the
  card, a device tool, onboarding through `finish_onboarding` with and without
  a card, a web search streaming while it is written, and a dropped connection
  resumed three ways.
- Route split: the real server recorded before and after against a stubbed
  OpenRouter. 24 responses, 57 usage rows, 56 ledger rows and 60 upstream
  request bodies, identical.
- Container: **there is no Docker on this machine**, so the Dockerfile's steps
  were replayed inside the official `node:26-alpine` filesystem (26.15.0) with
  `bwrap`. Install, build, the libsql smoke test, `/health` on a scratch
  `/data` and the `HEALTHCHECK` command all pass. Run a real `docker build`
  once (the Coolify preview deploy does).
- Structured analysis: **proved against a stubbed response, not a live one**
  (the main checkout's `.env` has no OpenRouter key).
  `server/src/__tests__/structured-analysis.test.ts`.

## What 1.x changed that the research did not say

All handled, listed because they affect later work.

- **Structured output is streamed now, for every model**, so the call the old
  patch protected no longer happens and no replacement patch is needed. The
  adapter's non-streamed method still has the strict schema; anything that
  calls it directly would fail.
- `chat()` sends a `MESSAGES_SNAPSHOT` before an interrupt, and the client
  replaces its transcript with it. Ours would have lost the journey and memory
  messages mid-turn. The server drops it.
- Approving a device tool is now two requests, and the first calls no model.
  It is charged nothing (the one-credit minimum would have charged it). Both
  count toward the 40-step loop ceiling.
- `sendMessage` stays pending through every device-tool continuation, so the
  app no longer awaits it.
- A failed connection reads "Stream response body read failed", not "XHR
  request failed".
- A tool's definition is matched between server and app by hash. A device tool
  that differs still runs. An approval that differs arrives with no tool name;
  the app reads it from the tool call and still asks.
- Prompt caching is on by default and sends the raw thread id as `session_id`.
  It is off (`promptCache: 'none'`).

## For the next workers

- **W1:** rewrite `modelRequestFor`. When you turn caching on, pass a hashed
  key; the default key is the raw thread id. The served model is on the
  finish chunk at `metadata.tanstack.model`. Keep the free approval request
  (`calledModel` in `metering.ts`).
- **W3:** the 8 MB limit is tight against the plan's caps. Four images at
  1.5 MB each are 8 MB as base64 on their own, and the plan re-sends the two
  latest image turns. Lower the per-image cap or raise the limit.
  `/onboarding/chat` has no limit.
- **W4:** server tools go in `chat/tools.ts`. The app already asks about
  `server-tool-approval` interrupts, but nothing tests one yet.
- **G1:** the lockfile now resolves zod 4.6.7 under the root's `^4.2.0`.
  `packageManager` is still pnpm 10.32.1; the Dockerfile installs 10.34.9 and
  ignores that field.

## Release step

Recorded in `V1.7-PLAN.md` section 5. There is no `MIN_BUILD` constant: set
`MIN_ANDROID_BUILD` and `MIN_IOS_BUILD` in the server's environment. Nothing
was changed now.

## Not verified

- Anything on a device. Hermes was checked only by reading the bundled code:
  the newer APIs it uses are polyfilled by Expo, guarded, or already used by
  other code in the app today.
- Any live OpenRouter call, including whether the summed cost matches
  OpenRouter's.
- A real `docker build`, and a live voice or transcription request on Node 26.

## Seen in passing, not changed (both older than this work)

- A reader with 0 neurons gets 429 `credit_turn_ceiling`, which the app words
  as "That message went round in circles". W1 removes that ceiling.
- The app looks for `"update":"restart"` in a 426 error message, but the
  transport's message never includes the body, so it always says to update
  from the store.

## Device tests for the owner

These need a preview server deployed from this branch (the owner runs the
deploy), and a development build of this branch pointed at it.

1. Ask Samwell to delete a highlight. **Allow**: it is deleted and he says so.
2. Ask again and **refuse**: nothing is deleted and he carries on.
3. Ask again and press **stop** while the card is up: the turn ends at once and
   the card goes.
4. Ask whether you have a particular book (a device tool): the step shows, then
   the answer.
5. Run onboarding to the end: say yes to a card, and check that his goodbye
   appears once and the conversation closes.
6. Ask something that needs a web search: the answer appears as it is written,
   with sources.
7. Mid-answer, switch aeroplane mode on for a few seconds and off: it says
   "Reconnecting…" and finishes. Try once during a tool step too.
8. Check the neurons spent for those turns against OpenRouter's activity page.
9. A 1.6 build against **production** (still the old server) works as before.

On the preview deploy also play one cloud voice and run one transcription.
