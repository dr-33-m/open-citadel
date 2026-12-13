# Worker W4: MCP connectors

You are one of several Orca workers building Open Citadel 1.7.0 in parallel.
Read, in order: `CLAUDE.md`, `DESIGN.md`, `V1.7-PLAN.md` (all of it, then
section 3 and the contracts at the end closely),
`docs/1.7.0-research/4-mcp.md` (§9 is the file outline), and
`docs/1.7.0-workers/reports/G2-report.md`: it has already merged, so you are on
TanStack AI 1.x and the research's 0.40 notes are out of date. **Load the
`open-citadel-design` and `open-citadel-structure` skills before writing any
UI.** Where documents disagree, `V1.7-PLAN.md` wins.

## The change

1. **The package.** `@tanstack/ai-mcp` 1.4.0, exact pin, in `server/`. The
   lockfile must resolve `@modelcontextprotocol/client` 2.3.0 or later.
2. **The catalog**, in `packages/samwell-shared/src/connectors.ts`: our own
   pinned list. For each connector: id, label, URL, scopes, a privacy line, and
   about 5 to 8 allowed tools with names and schemas we fix, each marked as a
   write or not **by us**, never from the server's annotations. A tool the
   server offers that is not in the catalog never reaches the model. Check the
   real tool names and schemas against each provider's current docs.
   - **Buffer**, read and write.
   - **Google Calendar, read-only, behind a flag.** The owner has not confirmed
     that a Google OAuth client exists. Read the client id and secret from the
     environment, keep Calendar hidden while they are unset, and `ask` your
     coordinator before wiring any real client id.
3. **Server**, in a new `server/src/connectors/` folder: OAuth 2.1 with the
   server as the client (PKCE, `state`, the `resource` parameter), tokens
   sealed with AES-256-GCM under `CONNECTOR_TOKEN_KEY` with a key version,
   libsql tables with raw SQL, the routes (list, start, callback, on or off,
   disconnect), disconnect revoking at the provider, and account deletion
   revoking and removing them. Signed-in accounts only, on every plan. The
   callback redirects to the build's own URL scheme (see `app.config.js`),
   and only to one of those schemes.
4. **In a turn.** Connector tools are appended in `server/src/chat/tools.ts`,
   the one place tools are assembled. Only the reader's connected, switched-on
   connectors. All `lazy`, so they cost about 200 tokens a request. Connect to a
   provider only when one of its tools is called, and close the connection when
   the run ends or is aborted. Allow two more steps when connectors are on. One
   persona line names the connected services. Results get a size cap and are
   framed as data, not instructions; an image in a result becomes a one-line
   text stand-in (worker W3 owns image handling and has not started). A
   provider that is down or has revoked us is an answer Samwell can give, not a
   failed turn.
5. **Approval.** Every write goes through the existing approval sheet, which
   shows who receives the data and the exact content. No "always allow". G2:
   the app already asks about `server-tool-approval` interrupts, but nothing
   tests one yet. Test it, approved and denied.
6. **App**, in `src/features/connectors/`, `src/query-manager/connectors/` and
   `src/services/connectors.ts`: a Connectors pane in Settings, a card for each
   connector, a consent sheet before connecting, the browser sheet with
   `expo-web-browser` (`openAuthSessionAsync`), connect, switch off and
   disconnect. The consent card says plainly that this data leaves zero data
   retention, for example: "Samwell's thinking stays private. What he sends to
   Buffer is kept by Buffer." Every state is drawn (loading, signed out,
   connecting, connected, needs reconnecting, failed), and failures are toasts.

No "paste any server URL" field. No new native modules.

## What you may edit

`server/src/connectors/` (new), `server/src/chat/tools.ts`, and only what
wiring it forces in `server/src/chat/route.ts`, `chat/prompts.ts`,
`server/src/db.ts` (new tables and account deletion), `server/src/index.ts`
(mounting routes), `server/package.json`, `pnpm-lock.yaml`, `.env.example`
files, `packages/samwell-shared/src/connectors.ts` and its export, the new app
folders above, `src/features/settings/` (the pane and its row only),
`src/services/cloud-chat.ts` (approval labels only) and the approval sheet.
Not yours: `server/src/chat/model-request.ts`, `metering.ts`, `admission.ts`
and everything about routing or the brain picker (worker W1 is rewriting them
now), `src/features/billing/`, root dependencies and native config (worker G1
is moving the app to Expo SDK 58 now).

## Constraints

- pnpm only, never npm or npx.
- House rules in `CLAUDE.md`. Copy in plain English, **no em dashes in
  user-facing copy**, Samwell is "he". Icons from `@/components/icons`.
- Do not push, deploy, publish or open a PR. Commit on your own branch in
  steps; the coordinator merges.
- Registering an app with a provider under the owner's name, accepting terms,
  or anything that costs money is the owner's: `ask`.
- Never log a token, a sealed token or a connector's results.

## Evidence that it is done

- `pnpm exec tsc --noEmit`, `pnpm exec vitest run`,
  `pnpm exec eslint src server/src packages` and `pnpm server:build`. The
  baseline before your work is 2 type errors (`color-swatch.tsx`,
  `ui/gold-button.tsx`), 1 failing test (`tts-route.test.ts`, "believes a cost
  of nothing...") and 103 lint errors: add none.
- Tests for: sealing and opening a token, the OAuth flow against a stub
  provider (including a wrong `state` and a wrong return scheme), a turn using
  a connector tool against a stub MCP server, a write approved and denied, a
  reader without connectors seeing no connector tools, and disconnect and
  account deletion revoking.

## Report

Write it to `docs/1.7.0-workers/reports/W4-report.md`, commit it, and give its
path in `worker_done`: each commit; each connector's pinned tools; what the
owner has to set up (every environment variable, the redirect URI, the Google
steps); what you could not verify against the real providers; and the device
tests for the owner.
