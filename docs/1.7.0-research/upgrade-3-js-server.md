# 1.7.0 upgrade research 3: JS libraries, server, tooling

Checked live on 2026-12-10 with `npm view`, GitHub advisories, release notes, and the 1.13.1 / 1.5.0 package sources.

## Recommendation

1. **Do the security bumps now. They are patch-level and change no APIs.** The repo is inside an advisory range for `drizzle-orm` (SQL injection, high), `zod` (memory exhaustion, high), `hono` (router/mount middleware bypass), `@hono/node-server` (path bypass), `fast-xml-parser` (quadratic CPU on `stopNodes`, which `blogs/feed-parser.ts` uses on feeds we don't control) and `vitest` (dev only).
2. **Move TanStack AI to 1.x in one change across server, app and shared code.** The migration is real but contained. It touches about 8 source files and 6 test files (map below).
3. **Run the server on Node 26 LTS.** Node 22 reaches end of life on 2027-04-30.
4. **Stay on the current major for pnpm, TypeScript, ESLint, Vitest, Hono, tailwind-variants and Drizzle.** Each has a new major, and each either breaks something silently or is blocked by a peer dependency (details below).

## Risks, most serious first

- **Old app builds against a 1.x server.** TanStack says: "A 1.0 client needs a 1.0 server." Installed 1.6.x binaries cannot get 1.7.0 over the air. They read approvals and client tools from the CUSTOM `approval-requested` / `tool-input-available` events, and 1.x no longer sends those. A 1.x server would break approvals and every client tool (most of Samwell's tools) for anyone who hasn't updated from the store. The owner has to choose:
  - (a) Set `MIN_BUILD` in `server/src/app-gate.ts` to 1.7.0's build once it is live in both stores. Old copies get the existing 426 "update" screen. This is simple but abrupt.
  - (b) Serve 1.7.0 on new `/v2/...` routes. Keep the old routes for a while on a frozen 0.40 stack in a separate workspace package with its own `@tanstack/ai@0.40.0` and `ai-openrouter@0.15.8`, then retire them with (a). npm aliases inside `server/` don't work, because the peer dependency resolves to the hoisted 1.x. `samwell-shared` would still hand the old route 1.x tool definitions, so test it.
- **Release freshness.** `@tanstack/ai` 1.13.1 and `ai-mcp` 1.4.0 were published yesterday, and `ai-client` 1.5.0 and `ai-openrouter` 1.2.0 two days ago. Keep exact pins, as the repo does today.
- **Bundle weight.** `@tanstack/ai` ESM grows from 1.9 to 5.0 MB and `ai-client` from 0.7 to 1.8 MB, and Metro does not tree-shake. Measure module count and bytecode before and after (as for lucide), and check `@ag-ui/core` and `@cfworker/json-schema` on Hermes.
- **pnpm 11+ ignores the `pnpm` field in `package.json`.** That field holds `patchedDependencies` (ten patches, including `expo-modules-core`), `onlyBuiltDependencies` and `peerDependencyRules`. Upgrading would silently stop applying them.

## Package table

| package | now (installed) | target | worth it? | breaking changes that touch us |
|---|---|---|---|---|
| `@tanstack/ai` | 0.40.0 | 1.13.1 | yes (needed for `ai-mcp` 1.x, interrupts) | see migration map |
| `@tanstack/ai-client` | 0.20.0 | 1.5.0 | yes | see migration map |
| `@tanstack/ai-openrouter` | 0.15.8 | 1.2.0 | yes | still pins `@openrouter/sdk` **0.13.20**, so `patches/@openrouter__sdk@0.13.20.patch` keeps applying. Prompt caching is on by default (0.22) and `server/src/openrouter.ts` also sets `cache_control` itself: check for doubled breakpoints and re-check the `CACHED_SHARE` forecast |
| `@tanstack/ai-mcp` | none | 1.4.0 | yes (feature) | depends on `@modelcontextprotocol/client ^2`. Make sure the lockfile resolves 2.3.0 or later (two advisories below that); 2.5.0 is current |
| `@tanstack/react-query` and both persist packages | 5.104.0 | 5.108.7 | yes, low risk | none |
| `zustand` | 5.0.12 | 5.1.0 | yes | `persist.rehydrate()` now returns a real Promise; we don't call it |
| `zod` (app, server, shared) | 4.4.3 | 4.6.7 | **yes, security** (GHSA-mrhx-c7xc-m3w5, below 4.6.6) | skip 4.5.x (memory regression in recursive schemas, fixed in 4.6). `z.properties()` was changed back to a check in 4.6.3; not used |
| `drizzle-orm` / `drizzle-kit` | 0.45.1 / 0.31.10 | 0.45.4 / 0.31.11 | **yes, security** (GHSA-gpj5-g38j-94v9, below 0.45.2) | none; `drizzle/` migrations unchanged. 1.0 is still `rc.6` |
| `tailwind-merge`, `linkedom`, `jszip`, `tsx`, `@expo-google-fonts/manrope` | 3.6.0, 0.18.13, 3.10.1, 4.21.0, 0.4.2 | 3.7.3, 0.18.15, 3.10.2, 4.23.15, 0.4.3 | yes, low risk | none. `jszip` still depends on `pako ~1.0.2`. Already current: `clsx`, `htmlparser2`, `@mozilla/readability`, `babel-plugin-transform-remove-console`, the other fonts |
| `tailwind-variants` | 3.3.1 | 4.1.0 | **not for 1.7.0** | 4.0 is breaking: stricter variant/slot types, `tailwind-merge` peer removed, `cn` changes. 37 vendored PanelUI files use `tv`. About 3.5x faster `tv()`, so worth doing later once PanelUI upstream is on v4 |
| `fast-xml-parser` | 5.11.2 | 5.12.1 | **yes, security** (GHSA-474x-hrwr-fgx4, GHSA-7cfw-w2rf-f3jc) | none |
| `pako` | 1.0.11 | **keep 1.0.11** | no | Pinned on purpose (commit d56df16): it is JSZip's own inflater, so `services/ranged-zip.ts` calls `inflateRaw` with no second copy in the bundle (`src/types/pako.d.ts` is hand-written for 1.x). Pako 3 would add a duplicate |
| `@hugeicons/core-free-icons` / `react-native` | 4.3.0 / 1.0.16 | 4.4.0 / 1.0.17 | yes | every deep import in `components/ui/icons.tsx` still exists |
| `lucide-react-native` | 1.49.0 | 1.89.0 | yes | **Still needed:** `components/icons.ts` has 128 deep imports plus the `LucideIcon` type. The `./icons/*` export map is unchanged, and all 128 files exist in 1.89.0 |
| `typescript` | ~6.0.3 | **stay 6.0.3** | no | 7.0.2 is blocked: `@typescript-eslint/parser` 8.75 allows only `typescript >=4.8.4 <6.1.0` |
| `eslint` | 9.39.5 | **stay 9.39.5** | no | 10.x is blocked: `eslint-config-expo` 58 uses `eslint-plugin-react` (peer up to ^9.7) and `eslint-plugin-import` (up to ^9) |
| `vitest` | 4.1.10 | 4.1.12 | **yes, security** (GHSA-82fw-gwwq-j7x9, below 4.1.11) | 5.x is deferred: clears mocks by default, fails un-awaited assertions, removes `sequential`. Worth a branch of its own |
| `@types/react` | 19.2.14 | ~19.3.0 | yes (SDK 58 pins react 19.3.0) | goes with the SDK bump |
| pnpm | 10.32.1 | **10.34.9** | yes | 11/12: `pnpm` field ignored, `onlyBuiltDependencies` replaced by `allowBuilds`, `.npmrc` limited to auth. Move the settings into `pnpm-workspace.yaml` first (pnpm 10 reads them there), then upgrade in a later release |
| `hono` | 4.12.28 | **4.13.24** | **yes, security** (GHSA-h7mg-cq63-vhpq, -4m76-xfj5-7975, -46wx-v44x-9hh2) | none. 5.0 (2026-12-08) is ESM-only and moves adapters out; too new |
| `@hono/node-server` | 2.0.8 | 2.1.11 | **yes, security** (GHSA-jpvv-r467-5p4w, -9mqv-5hh9-4cgg) | none (peer `hono ^4 \|\| ^5`) |
| `@libsql/client` | 0.17.4 | 0.18.0 | optional | no changelog. Mostly a `libsql` bump. Smoke-test in the musl container |
| `jose` (server) | 6.2.12 | 6.3.1 | yes | none (`ai-mcp` needs ^6.2.12 too) |
| `dotenv` | 17.4.2 | 18.0.10 or remove | optional | 18 drops `.env.vault` and preloading. `import 'dotenv/config'` still works. Node 22+ `process.loadEnvFile()` could replace it |
| `typescript` (server) | ~5.9.2 (a second copy in `server/node_modules`) | ~6.0.3 | yes | server tsconfig (ES2022 / ESNext / Bundler) is already compatible with 6.0. One compiler for the repo |
| `@types/node` | 24.13.3 | ^26 | yes, with Node 26 | none |
| Docker / Node | `node:22-alpine`, no `.nvmrc` or `engines` | `node:26-alpine` (26.15.0, LTS until 2029-04) | yes | **Node 25 and later no longer ship corepack**, so `RUN corepack enable` fails. Use `RUN npm i -g pnpm@10.34.9` instead. Add `.nvmrc` (26) and `engines.node`. `node:24-alpine` is the lower-risk fallback (still has corepack; supported until 2028-04) |

**Workarounds:**

- `server/src/compaction.ts` says it was written out because `ai-compaction` peers `^0.52` and the repo pins 0.40. `@tanstack/ai-compaction` 1.1.0 needs `^1.5.0`, so most of those 513 lines can go after 1.x lands (follow-up; `summarizeOldest` checkpoints become a custom strategy).
- `server/src/web-search.ts` (citations dropped by the adapter) is still needed.
- No other workaround comments name these libraries.

## TanStack AI migration map (0.40 / 0.20 / 0.15.8 to 1.13.1 / 1.5.0 / 1.2.0)

Sources: `docs/migration/v1.md` and `docs/interrupts/migration.md` in TanStack/ai, the changelogs, and the 1.13.1 dist. There is no codemod for interrupts. The `ag-ui-compliance` codemod only renames `body` to `forwardedProps`, which we already use.

**APIs that still work:** `chat`, `toHttpResponse`, `maxIterations`, `toolDefinition` (including from `@tanstack/ai/client`), `needsApproval`, `.client()`, `clientTools`, `xhrHttpStream`, `ChatClient.sendMessage/stop/reload/setMessagesManually/getIsLoading/getMessages`, the `connect-wrapper` synthetic `RUN_FINISHED` (`connection-adapters.js:614`), and the tool-call part states (`approval-requested`, `approval-responded`, `input-complete`).

### Breaking changes that touch us

1. **Approvals become interrupts.** `addToolApprovalResponse` is removed.
   - Instead, find the `kind: 'tool-approval'` item in `client.getInterrupts()` (or react in `onInterruptStateChange`) and call `interrupt.resolveInterrupt(approved)`. `resolveInterrupt(false)` is a denial; `interrupt.cancel()` is an abort with no answer.
   - Several pending items form a batch that is submitted all at once: use `resolveInterrupts(fn)` instead of the current one-by-one loop.
   - MCP server tools that need approval arrive as `kind: 'server-tool-approval'` (ai-client 1.4).
2. **CUSTOM `approval-requested` and `tool-input-available` are gone.** The run now ends with `RUN_FINISHED` carrying an interrupt outcome:
   - approvals use reason `tool_call`
   - client tools use reason `tanstack:client_tool_execution`
   - the client runs `.client()` tools on its own
   - a client tool resumes only if the server and client schemas match (ours already come from the shared `samwell-shared` definitions)
3. **The server must forward `parentRunId` and `resume`.** A continuation is a new request with the same `threadId`, a new `runId` and a `resume` payload. Use `chatParamsFromRequestBody(body)`, which also turns AG-UI wire messages into `ModelMessage`s. In 1.x the wire messages carry `content`/`toolCalls` and fan-out roles, not `parts` (#1174).
4. **`threadId` is required** on `chat()` and `ChatClient`. The `data` copy of `forwardedProps` is gone. The `toolName` alias on `TOOL_CALL_START` is gone; use `toolCallName`.
5. **Run lifecycle on the wire.**
   - `chat()` now sends one public `RUN_STARTED`, but still sends a `RUN_FINISHED` (`finishReason: tool_calls`) after each server-tool step (`activities/chat/index.js` ~1450).
   - Wire usage is spec `usage[]` plus `metadata.tanstack`. `restorePublicUsage` puts it back in-process and on the client.
   - Prompt caching is on by default. The default loop strategy is now `maxIterations(5)` combined with `untilFinishReason(['length'])`, so the server's own `maxIterations(...)` loses the length stop.
6. **ai-client behaviour.** A message sent while busy is now *queued* (0.22, `queue.whenBusy`), not dropped. Low impact because `cloud-chat.ts` builds one `ChatClient` per turn.
7. **`chat({stream:false})` returns a `ChatResult`** (0.39). We only use `outputSchema`, which still resolves to the parsed object.

### Files and size of change

| file | change | size |
|---|---|---|
| `server/src/index.ts` | use `chatParamsFromRequestBody`; pass `threadId`/`runId`/`parentRunId`/`resume`; drop the `body.data?.*` fallbacks (lines 143, 173, 248–253) on the new route; recheck `isCountableUserTurn`, `loop.continuations`/`TOOL_LOOP_CEILING` and `meterStream` against `RUN_FINISHED` with an interrupt outcome | ~100–150 lines |
| `server/src/one-run.ts` | **rewrite.** Its trigger, a second `RUN_STARTED`, never comes in 1.x. Without a rewrite, after a web search it would hold back the whole streamed answer until the final `RUN_FINISHED`. Sum usage with the `onUsage` middleware hook (already used in `structured-analysis.ts`), and drop the step `RUN_FINISHED`s whose `finishReason` is `tool_calls` | ~144 lines replaced |
| `server/src/onboarding.ts` | same request handling as index.ts; `threadId` required | ~30 |
| `server/src/structured-analysis.ts` | add `threadId` | ~3 |
| `server/src/compaction.ts` | compiles as is; swap to `@tanstack/ai-compaction` later | 0 now |
| `src/services/cloud-chat.ts` | replace `collectApproval` and the CUSTOM branches of `readToolName` (1025–1060); turn the approval drain (1544–1641) into interrupt handling; make `stop()` cancel pending interrupts; check the `RUN_FINISHED`/`tool_calls` continuation count (1427–1450) against the restored `finishReason` | ~150–250 |
| `src/services/cloud-turn-resume.ts` | APIs are unchanged; check that `reload()` after a drop during an interrupt continuation resends `resume` | small |
| `src/services/onboarding-tools/*` | `clientTools` unchanged; `finish_onboarding` (a client tool that never returns) is now a pending interrupt, so check that it still ends the turn | small |
| `packages/samwell-shared/package.json` | change peer `@tanstack/ai: "*"` to `"^1.13.0"`; the tool files are unchanged | 1 |
| tests | rewrite the fixtures that send CUSTOM events in `chat-client-finish.test.ts`, `cloud-chat.test.ts`, `finish-turn.test.ts`, `server/__tests__/one-run.test.ts` and `one-run-client.test.ts` (the last uses `ChatClient` against server output); check `reply-sequence.test.ts` | ~6 files |

Optional 1.x extras: `defaultModelOptions` on `openRouterText` (1.12) could set `PROVIDER_PREFERENCES` once, and `StreamHttpError` (1.5) could replace the hand-rolled `readStatus` checks.

## Upgrade order (one PR per step, each verified before the next)

Every step runs `pnpm exec tsc --noEmit`, `pnpm exec vitest run` (the root config includes the server tests), `pnpm exec eslint src server/src packages`, and `pnpm server:build`.

0. **pnpm 10.34.9** (`packageManager`). Check: `pnpm install --frozen-lockfile` succeeds and all ten patches apply.
1. **Security patches:** `drizzle-orm` 0.45.4 and `drizzle-kit` 0.31.11, `zod` 4.6.7 (root, server, shared), `fast-xml-parser` 5.12.1, `hono` 4.13.24 and `@hono/node-server` 2.1.11, server `jose` 6.3.1, `vitest` 4.1.12. Extra checks: `pnpm exec drizzle-kit generate` writes no new migration, the feed-parser tests pass, the server starts and `/health` answers.
2. **Low-risk app libraries:** react-query (all three) 5.108.7, zustand 5.1.0, tailwind-merge 3.7.3, linkedom 0.18.15, jszip 3.10.2, hugeicons 4.4.0 / 1.0.17, lucide 1.89.0, manrope 0.4.3. Extra checks: a dev build on device, a pass through every screen, the Metro module count unchanged.
3. **Server engine:** `node:26-alpine` with pnpm installed by npm (no corepack), `.nvmrc` and `engines`, `@types/node` ^26, server `typescript` ~6.0.3 (delete the nested 5.9), tsx 4.23.15, `@libsql/client` 0.18.0, dotenv 18 or removed. Extra checks: `docker build`, run the container with a scratch `/data`, `/health`, one TTS and one transcription request, then a Coolify preview deploy.
4. **TanStack AI 1.x** (`ai`, `ai-client` and `ai-openrouter` together, exact pins), with the old-client decision. Server first (server tests green), then the app (cloud-chat tests green). Then on device against the preview server:
   - a delete approval (approve and deny), and a stop while one waits
   - a client-tool turn, and onboarding through `finish_onboarding`
   - a web-search turn that streams while it is written
   - a dropped connection and resume
   - a 1.6.x build against production

   Also check that summed `usage_events` match the OpenRouter cost, and compare bundle size with step 2.
5. **`@tanstack/ai-mcp` 1.4.0** for connectors (`@modelcontextprotocol/client` 2.3.0 or later in the lockfile).
6. **After 1.7.0:** `ai-compaction` in place of `compaction.ts`, tailwind-variants 4, Vitest 5, pnpm 11 (settings moved to `pnpm-workspace.yaml` first), Hono 5, TypeScript 7 and ESLint 10 (once typescript-eslint and the Expo config allow them), Drizzle 1.0.
