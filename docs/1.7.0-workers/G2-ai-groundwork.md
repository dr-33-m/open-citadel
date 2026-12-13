# Worker G2: AI groundwork (TanStack AI 1.x, server engine, chat route split)

You are one of several Orca workers building Open Citadel 1.7.0 in parallel.
Read, in order: `CLAUDE.md`, `V1.7-PLAN.md` (all of it),
`docs/1.7.0-research/upgrade-3-js-server.md` (the TanStack migration map is
your main guide), and the `@openrouter/sdk` parts of
`docs/1.7.0-research/upgrade-2-media-ai.md`. Skim
`docs/1.7.0-research/1-router.md`, `3-attachments.md` and `4-mcp.md` so the
seams you cut fit the workers who come after you. Where documents disagree,
`V1.7-PLAN.md` wins.

## The change

1. **TanStack AI 1.x** across server, app and shared code in one change:
   `@tanstack/ai` 1.13.1, `@tanstack/ai-client` 1.5.0, `@tanstack/ai-openrouter`
   1.2.0, exact pins; `samwell-shared`'s peer to `^1.13.0`. Follow the
   migration map: approvals become interrupts (`resolveInterrupt`, batched
   with `resolveInterrupts`), the CUSTOM `approval-requested` and
   `tool-input-available` events go, the server passes `threadId`, `runId`,
   `parentRunId` and `resume` (use `chatParamsFromRequestBody`),
   `server/src/one-run.ts` is rewritten (sum usage with `onUsage`, drop the
   `tool_calls` step `RUN_FINISHED`s, never hold back a streamed answer), and
   the loop strategy keeps a length stop. Check `ai-openrouter`'s default
   prompt caching against the `cache_control` the server already sets, so
   breakpoints are not doubled.
2. **Drop `patches/@openrouter__sdk@0.13.20.patch`** and its
   `patchedDependencies` entry, then prove a **non-streamed structured
   analysis** (`server/src/structured-analysis.ts`) still parses. If it does
   not, add the smallest patch to `@tanstack/ai-openrouter` instead, as
   upgrade-2 describes. A live call needs the OpenRouter key from the
   gitignored root `.env` of the main checkout; if you cannot reach one, prove
   it against a recorded response and say so.
3. **Server engine:** `node:26-alpine` in the `Dockerfile` (no corepack: install
   pnpm 10.34.9 with npm), `.nvmrc` and `engines.node`, `@types/node` ^26,
   server TypeScript ~6.0.3 (remove the nested 5.9), and the server security
   bumps: `hono` 4.13.24, `@hono/node-server` 2.1.11, `jose` 6.3.1, `zod` 4.6.7
   in `server/` and `packages/samwell-shared`, `tsx` 4.23.15,
   `@libsql/client` 0.18.0 if it passes a smoke test in the musl container.
4. **A body size limit** on `/chat/http` with `hono/body-limit` (8 MB), and a
   test.
5. **A modality-aware token estimate** in compaction: `contentText` in
   `server/src/compaction.ts` must not stringify an image part's base64 (one
   photo currently reads as about 167k tokens). An image part counts as a flat
   2,500 tokens, the constant living in a new
   `packages/samwell-shared/src/attachments.ts` (worker W3 extends this file
   later). The same fix in the app's `src/services/context-budget.ts`. Tests.
6. **Split the `/chat/http` route** out of `server/src/index.ts` into a folder
   (`server/src/chat/`) with one file per concern: reading and checking the
   request, the model request options (one function building everything passed
   to `openRouterText` and `modelOptions` for a turn; worker W1 rewrites it for
   the Auto Router), assembling the tools (one place that lists server and
   client tools; worker W4 appends connector tools there), metering
   (`meterStream` and the credit settle), and the route that wires them. A
   **behaviour-preserving** refactor apart from the TanStack migration: same
   responses, same metering. Keep `index.ts` as the entry that mounts it.
   Budgets from `CLAUDE.md` apply (services about 200 lines).

The release decision for old app copies is settled: **cut over and force the
update.** There are no `/v2` routes and no frozen 0.40 copy. The 1.x server is
deployed only after 1.7.0 is live in both stores, and `MIN_BUILD` in
`server/src/app-gate.ts` is raised the same day. Do not change `MIN_BUILD` now;
add a short note to `V1.7-PLAN.md` section 5 recording the release step.

## What you may edit

`server/` (all of it), `packages/samwell-shared/`, `Dockerfile`, `.nvmrc`, the
`@tanstack/*` entries in the root `package.json`, `pnpm-lock.yaml`,
`patches/@openrouter__sdk@0.13.20.patch` and its `patchedDependencies` line,
`src/services/cloud-chat.ts`, `src/services/cloud-turn-resume.ts`,
`src/services/onboarding-tools/`, `src/services/context-budget.ts`, the chat
tests, and whatever else in `src/` the TanStack migration forces (approval
sheet wiring, for example). Not yours: the other root dependencies, `app.json`,
native config, `patches/` other than the OpenRouter one (worker G1 owns the
Expo SDK 58 upgrade), `src/features/billing/` and `src/features/tts/` (worker W2).

## Constraints

- pnpm only, never npm or npx (inside the `Dockerfile`, installing pnpm itself
  with npm is the one exception).
- House rules in `CLAUDE.md`. Logic out of routes, small files, one copy of
  each decision.
- Do not deploy to Coolify, push, publish or open a PR. Commit on your own
  branch in steps (server engine and security; TanStack server; TanStack app;
  route split; body limit and estimate); the coordinator merges.
- Measure the app bundle before and after the TanStack bump (Metro module count
  and bundle bytes from `pnpm exec expo export --platform android`), and
  report both numbers: the 1.x packages are 2 to 3 times larger and Metro does
  not tree-shake.

## Evidence that it is done

- `pnpm exec tsc --noEmit`, `pnpm exec vitest run` (includes the server tests),
  `pnpm exec eslint src server/src packages`, and the server build
  (`pnpm server:build`) clean.
- The migrated tests (upgrade-3 lists them) pass and cover: an approval
  approved and denied, a stop while an approval waits, a client-tool turn,
  onboarding through `finish_onboarding`, a web-search turn that streams while
  it is written, a dropped connection and resume.
- `docker build` succeeds and the container answers `/health` with a scratch
  `/data`.
- The structured-analysis proof from step 2.

## Report

Your `worker_done` report lists: each commit; the final shape of
`server/src/chat/` (file, purpose, line count); the bundle numbers; what you
could not verify; and the on-device tests for the owner (upgrade-3 step 4),
which need a preview server deploy the owner runs.
