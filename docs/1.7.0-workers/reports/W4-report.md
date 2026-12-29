# W4 report: MCP connectors

Branch `dr-33-m/w4-mcp`. Done and committed; nothing pushed or deployed.
`dr-33-m/check-worktree-base-branch` at `a9b50bd` (G1 and W1) is merged in.

Connectors stay **off** on any server until two environment variables are set,
and Google Calendar stays hidden until two more are.

## Commits

| Commit | What |
|---|---|
| `7147b50` | The catalog in `samwell-shared`; `@tanstack/ai-mcp` 1.4.0 and `@modelcontextprotocol/client` 2.5.0, exact pins |
| `4aec80d` | Server: sign-in, sealed tokens, routes, tools in a turn, disconnect and account deletion |
| `dd3b1e5` | The approval sheet for connector writes, and the first tests of a `server-tool-approval` |
| `22b6570` | Merge of G1 |
| `bec039f` | The connectors' database schema moved to its own file |
| `bf27163` | App: the Connectors page in Settings |
| `48ed348` | Merge of W1 (one conflict, in `chat/route.ts`) |
| `da07f7d` | Approval sheet spacing |

## Each connector's pinned tools

Names, descriptions, schemas and the write flag are ours, in
`packages/samwell-shared/src/connectors.ts`. Nothing the provider says about its
tools reaches the model, and a tool not listed here is never offered.

**Buffer** (`https://mcp.buffer.com/mcp`). Scopes: `offline_access`,
`account:read`, `posts:read`, `posts:write`, `ideas:read`, `ideas:write`,
`insights:read`.

| Tool | Write | Takes |
|---|---|---|
| `get_account` | | nothing |
| `list_channels` | | `organizationId` |
| `list_posts` | | `organizationId`, `channelIds?`, `status?`, `includeMetrics?`, `first?`, `after?` |
| `get_post` | | `postId`, `includeMetrics?` |
| `get_aggregated_post_metrics` | | `organizationId`, `startDateTime`, `endDateTime`, `channelIds?` |
| `list_ideas` | | `organizationId`, `first?`, `after?` |
| `create_post` | **yes** | `channelId`, `channelName`, `text`, `mode`, `schedulingType`, `dueAt?`, `saveToDraft?` |
| `create_idea` | **yes** | `organizationId`, `content: { title?, text }` |

No edit or delete. `create_post` is text only.

**Google Calendar** (`https://calendarmcp.googleapis.com/mcp/v1`), all reads.
Scopes: `calendar.calendarlist.readonly`, `calendar.events.readonly`,
`calendar.events.freebusy`.

`list_calendars`, `list_events`, `search_events`, `get_event`, `suggest_time`.

In a turn they are lazy: a request carries only the names, about 160 tokens for
Buffer and 200 for both, plus a persona line of about 65.

## What the owner has to set up

### Server environment (Coolify)

| Variable | Value | Without it |
|---|---|---|
| `CONNECTOR_TOKEN_KEY` | `openssl rand -base64 32`. Keep a copy: changing it in place means every reader connects again. To rotate: `2:<new>,1:<old>` | No connectors |
| `CONNECTOR_PUBLIC_URL` | The server's public `https` address, no path | No connectors |
| `GOOGLE_CALENDAR_CLIENT_ID` | From Google, below | No Google Calendar |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | From Google, below | No Google Calendar |

The app needs no new variables. Check with `curl <server>/health`:
`"connectors": ["buffer"]` (plus `"google_calendar"` once Google is set).

**Redirect URI:** `<CONNECTOR_PUBLIC_URL>/connectors/callback`. The preview and
production servers each have their own.

### Buffer

Nothing to create by hand. The first time anyone presses Connect, the server
registers itself with Buffer as "Open Citadel" (dynamic client registration).
**Setting the two variables is therefore what registers an app under your name,
so read Buffer's API terms first** (buffer.com/legal#api, dated 2026-08-05).
They allow a publicly distributed application, but they restrict using
Buffer's name and marks, and using content from the API to populate other
services. One Buffer example page limits aggregate metrics with a *personal API
key* to personal workflows; we use OAuth, and I found no rule either way for
that.

### Google Calendar

I wired no client id. When you want it:

1. In a Google Cloud project, enable **Google Calendar API** and **Calendar MCP
   API** (`calendarmcp.googleapis.com`).
2. Google Auth Platform: consent screen, audience External. Under Data Access
   add `calendar.calendarlist.readonly`, `calendar.events.readonly` and
   `calendar.events.freebusy`. While unverified, add yourself as a test user.
3. Clients, Create client: **Web application**, the redirect URI above, and
   tick **"Use this client for an AI-powered agent"**.
4. Set the two variables and redeploy.
5. Before the public can use it: sensitive-scope verification (privacy policy,
   demo video, a reason for each scope, up to 10 days).

Google's setup guide also says an app "must screen prompts and responses" for
malicious content, with Model Armor or a solution of its own that it
documents. What we have: results are capped and marked as data rather than
instructions, and Calendar is read only. Whether that is enough is your call.

### Privacy policy

It needs to say that readers can connect Buffer and Google Calendar, that we
hold their tokens encrypted, and that what is sent to those services is kept by
them. Google's review reads this, and so may App Review.

## Where I went beyond the brief

- **A fifth step in the sign-in, `POST /connectors/finish`.** The callback does
  not connect anything: it sends the app a one-time ticket, and the signed-in
  app hands it back. Without this, someone could start a sign-in on their own
  account, send the link to another person, and get that person's Buffer.
- **A post's channel is checked.** The approval sheet shows the channel's name,
  which the model supplies. The server reads the channel by id first and posts
  nothing if the name is not that channel's.
- The callback's `code` and `state` are stripped from the request log.
- The approval sheet is now a `FitSheet`, so a long post scrolls between a
  pinned question and pinned buttons. This affects every approval.

## Evidence

On the merged branch:

- `tsc --noEmit`: 2 errors, the baseline two.
- `vitest run`: 2,176 pass, 1 fails (the known `tts-route` test).
- `eslint src server/src packages`: 103 errors, the baseline. None in my files.
- `pnpm server:build`: clean. `expo export --platform android`: bundles.
- The real server booted: `/health` lists only Buffer, an unknown `state` gets
  the "expired" page, no token gets 401, and the log holds neither code nor
  state.

New tests, against a stub provider whose MCP side is the SDK's own server:

| Required | Where |
|---|---|
| Sealing and opening a token | `connectors-seal.test.ts` |
| The OAuth flow, wrong `state`, wrong return scheme | `connectors-routes.test.ts` |
| A turn using a connector tool | `connectors-turn.test.ts` |
| A write approved and denied, through the app's real chat client | `cloud-turn.test.ts` |
| No connectors, no connector tools | `connectors-turn.test.ts` |
| Disconnect and account deletion revoke | `connectors-routes.test.ts` |

**A flaky test that is not mine:** `cloud-turn.test.ts`, "pauses a model that
keeps asking for the same thing", fails when that file is run on its own and
passes in the full suite. It does the same on the integration branch without my
work.

## Not verified against the real providers

The only live calls were to both providers' public sign-in metadata, which
discovery reads correctly. **No real sign-in, registration, token refresh,
revocation or tool call has happened.**

- Buffer's tool names and parameters come from its docs page, not from a live
  `tools/list`. The docs do not give the shape of `content` for `create_idea`
  beyond the field names.
- That Buffer's `get_channel` returns the channel's name. If it does not, every
  post is refused. This is the first thing to try.
- That the scopes above are enough for each tool; Buffer does not map them.
- Channels that need images or extra settings (Instagram, Pinterest, YouTube,
  TikTok, possibly Facebook) will probably refuse a text-only post. Samwell
  reports Buffer's reason.
- Everything about Google, including whether it accepts the `resource`
  parameter and whether its revoke address accepts our extra client fields.
- Nothing has run on a device, and no `docker build`.

## Left to do

- **The steps under a reply are unnamed.** A connector call reads "Working on
  it" / "Done", and the lazy-tool lookup shows as a step of its own. The fix is
  in `src/utils/turn-activity.ts` (titles for connector tools, and skip
  `__lazy__tool__discovery__`), which was not mine to edit.
- **W3:** an image in a result becomes one line of text, in the `image` case of
  `blockText` in `server/src/connectors/results.ts`. Swap in the shared
  stand-in there.

## Device tests for the owner

Deploy a preview server from this branch with the first two variables, and use a
development build pointed at it. Android and iPhone for 3.

1. Signed out: Settings, Connectors says "Sign in to connect", and SIGN IN
   opens Profile.
2. Signed in: a Buffer card. CONNECT opens the consent sheet.
3. CONNECT BUFFER, allow in the browser: you land back in the app (not on an
   "Unmatched route" screen), and the card says connected.
4. Connect again after disconnecting, and close the browser without allowing:
   the card goes back, with no error. Then refuse on Buffer's page: a toast.
5. Ask "What have I got scheduled in Buffer?": the line reads "Asking Buffer…"
   and the answer matches Buffer.
6. Ask him to queue a post. The sheet shows the channel, when and the exact
   words, with no "allow for this session". CANCEL: nothing appears in Buffer.
   Ask again and SEND IT: it is in the queue, on that channel.
7. Ask for a very long post: the words scroll, the buttons stay put.
8. Switch Buffer off and ask about it: he cannot see it.
9. Remove Open Citadel inside Buffer's settings, then ask: he says to connect
   again, and the card offers CONNECT AGAIN.
10. Disconnect, and check Buffer no longer lists Open Citadel.
11. Aeroplane mode, open Connectors: "Could not load", and TRY AGAIN works once
    back online.
12. Delete a highlight through Samwell: the approval sheet still looks right.
13. Delete a throwaway account that had Buffer connected: Buffer no longer
    lists it.
