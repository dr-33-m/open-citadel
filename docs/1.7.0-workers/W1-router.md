# Worker W1: one router for every plan

You are one of several Orca workers building Open Citadel 1.7.0 in parallel.
Read, in order: `CLAUDE.md`, `V1.7-PLAN.md` (all of it, then section 1's
Routing and Naming the brain, and the contracts at the end, closely),
`docs/1.7.0-research/1-router.md` (§9 is the file-level impact map), and
`docs/1.7.0-workers/reports/G2-report.md` and `W2-report.md`: both have
already merged and your work sits on top of theirs. **Load the
`open-citadel-structure` skill before writing code, and `open-citadel-design`
before changing any screen.** Where documents disagree, `V1.7-PLAN.md` wins:
the research proposes an allow-list and the plan says there is none.

## The change

1. **Check `max_price` first.** Verify that `provider.max_price` filters the
   Auto Router's picks, and that `@tanstack/ai-openrouter` 1.2.0 puts it on
   the wire (record the outgoing request body). The main checkout's `.env` has
   no OpenRouter key: use the docs and a stubbed upstream, and `ask` your
   coordinator for a key if only a live call can settle it. If it does not work
   as the plan assumes, `ask` before building around it.
2. **Rewrite `modelRequestFor`** (`server/src/chat/model-request.ts`). It stays
   the one function that builds the request options for a turn, because W3 adds
   the image constraint through it. `openrouter/auto` for reader chat and
   Compass; no allow-list; no `models` array; `provider: { zdr: true }` on every
   request; `session_id` as an opaque hash of the thread id (never the raw id,
   which `ai-openrouter`'s default cache key would send); Claude's top-level
   `cacheControl`; `max_price` worked out from the reader's remaining neurons by
   a pure, tested function, the same on every plan. A price ceiling so low that
   nothing qualifies must still end in an answer or a clear "out of neurons",
   never a raw upstream error. Choose the context budget compaction works to
   now that the model is unknown in advance, and say why. Check that
   `parallelToolCalls: false` still holds on `openrouter/auto`.
3. **Metering.** No reservation up front and no per-turn credit ceiling. Before
   a turn: the reader has neurons left. After it: charge what OpenRouter says
   the turn cost (`usage.cost`, summed over steps, cache writes included, plus
   the web search cost). If `cost` is missing, price from the served model, then
   from the dearest known. A last-turn overshoot stops the balance at zero.
   Record the served model, not `openrouter/auto`, on the usage event. Keep
   G2's free approval request (`calledModel` in `metering.ts`). Today a reader
   with 0 neurons gets 429 `credit_turn_ceiling`, worded "That message went
   round in circles": they must get the 402 that carries W2's upgrade offer.
4. **Delete `server/src/fallback-models.ts`** and its test.
5. **Background jobs stay on one fixed cheap model**, chosen by the server:
   chat titles, tags, takeaways, journal, compaction summaries, transcript
   work, onboarding. The app stops sending `modelId` to them. All of them send
   `zdr: true`.
6. **Router logging.** Send `X-OpenRouter-Metadata: enabled` and log each
   turn's served model, candidates and reason, so switches and their cost can be
   counted. Never log message content.
7. **`cost_tier` and `excluded_models`:** check whether this SDK version passes
   them. If it does not, they are set on the OpenRouter workspace Routing page:
   write the owner's step into your report (`cost_tier` starts at `medium`).
8. **Naming the brain.** A `samwell-brain` custom chunk (`{ modelId, label }`)
   beside `samwell-credits`, from the served model (G2: it is on the finish
   chunk at `metadata.tanstack.model`). Ids can arrive dated; labels come from
   the model list `model-context.ts` refreshes. The thought panel reads
   "Thought for 8 seconds with Claude Sonnet 5.5", or "Answered with Claude
   Haiku 5.5" with no reasoning. A reopened chat should still say it, if the
   panel's other facts survive reopening.
9. **Remove the brain picker and the thinking-budget setting** everywhere
   outside billing: Settings, the chat brain sheet, the Samwell page, the
   stores, and the shared plan-to-model gating (§9 lists the files). Delete what
   nothing uses any more. On-device brains are not part of this: the local
   model choice stays.

Old app copies need no support: the release cuts over and forces the update.

## What you may edit

`server/` except `server/src/chat/tools.ts` and any `server/src/connectors/`
folder (worker W4), `packages/samwell-shared/` except `voices.ts`,
`attachments.ts` and any connectors file, and the app files §9 of the research
names, plus what removing the picker forces. W4 is also editing
`chat/route.ts`, `chat/prompts.ts`, `db.ts` (new tables), `index.ts` (new
routes), `cloud-chat.ts` (approval labels) and the settings panes: keep your
edits there tight so the merge stays easy. Not yours: `src/features/billing/`
(W2 did it; touch it only if a removed export forces it, and say so), root
dependencies and native config (worker G1 is moving the app to Expo SDK 58 at
the same time).

## Constraints

- pnpm only, never npm or npx.
- House rules in `CLAUDE.md`. Copy in plain English, **no em dashes in
  user-facing copy**, Samwell is "he".
- Do not push, deploy, publish or open a PR. Commit on your own branch in
  steps; the coordinator merges.
- Spending money, or changing anything on the OpenRouter account, is the
  owner's: `ask`.

## Evidence that it is done

- `pnpm exec tsc --noEmit`, `pnpm exec vitest run`,
  `pnpm exec eslint src server/src packages` and `pnpm server:build`. The
  baseline before your work is 2 type errors (`color-swatch.tsx`,
  `ui/gold-button.tsx`), 1 failing test (`tts-route.test.ts`, "believes a cost
  of nothing...") and 103 lint errors: add none.
- Tests for: the request options (ZDR on every request, hashed session id, no
  `models`), `max_price` from the balance (full, low, almost nothing), charging
  from `usage.cost` and each fallback, the zero-balance answer, and the
  `samwell-brain` chunk through to what the app stores.
- A search showing nothing still reads the removed picker or thinking budget.

## Report

Write it to `docs/1.7.0-workers/reports/W1-report.md`, commit it, and give its
path in `worker_done`: each commit; the `max_price` finding and how it was
proved; the files deleted; the owner's OpenRouter steps; what you could not
verify; and the tests for the owner to run against a preview server and a
device.
