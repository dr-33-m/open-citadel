# 4. MCP connectors for Samwell: research

## Recommendation

Use **`@tanstack/ai-mcp` on the server** with a **curated catalog** of connectors. The catalog pins each connector's tool names and schemas, and marks which tools write. Connect with OAuth: the server runs the flow and holds the tokens, encrypted, and the app opens a browser sheet. Tools are `lazy` (loaded only when the conversation needs them), so the prompt prefix stays stable. Every write tool goes through the app's existing approval sheet. Connectors are on every plan and need a signed-in account (not a guest).

**v1 catalog: Buffer and Google Calendar.** TradingView's terms forbid this use, so it is out (details below). For market data, offer a market-data connector that permits use inside an app, after checking its licence.

### Decisions for the owner

1. **TanStack version.** Option (a): stay on `@tanstack/ai` 0.40 with `@tanstack/ai-mcp@0.2.3`, the last release that pins 0.40. Option (b): move to `@tanstack/ai` 1.13, `ai-mcp` 1.4 and `ai-openrouter` 1.2. That move switches approvals to interrupts (`resolveInterrupt`), which touches `cloud-chat.ts`. **If item 1 (the router) upgrades the OpenRouter adapter, do this upgrade once, there.**
2. **Curated only in v1** (recommended), or also a "paste any server URL" field.
3. **Google verification.** Accept Google's sensitive-scope review (privacy policy, demo video, up to 10 days), or ship Calendar later.
4. **Which market-data provider** replaces TradingView, if any.
5. **What a connector may write.** Recommended: every write needs a tap, and "always allow" lasts only for the current chat.

## 1. TanStack AI and MCP

**TanStack ships an MCP client.** `npm view @tanstack/ai-mcp` returns 1.4.0, published 2026-12-09, described as "Host-side Model Context Protocol client for TanStack AI: discover and run MCP server tools, resources, and prompts in any adapter's chat() loop". The latest `@tanstack/ai` is 1.13.1.

- **0.40 already supports it.** The installed `node_modules/@tanstack/ai/dist/esm/activities/chat/index.d.ts:87` declares `mcp?: ChatMCPOptions`. `tool-definition.d.ts` already has `lazy?` and `needsApproval?`.
- **Version pins.** `@tanstack/ai-mcp@0.2.3` depends on `{"@tanstack/ai":"0.40.0","@modelcontextprotocol/sdk":"^1.29.0"}`. Version 1.x needs `@tanstack/ai ^1.13.0` and `@modelcontextprotocol/client ^2.0.0`.
- **API.** `createMCPClient({ transport: { type: 'http' | 'sse', url, headers?, authProvider? }, prefix })`, then `tools: await mcp.tools()` or `chat({ mcp: { clients, connection, lazyTools } })`. These come from the package's `skills/ai-mcp/SKILL.md` and the 0.2.3 `src/transport.ts`. The skill also says: "Do NOT use this package for browser/client-side code — MCP connections are server-side only."
- **Transports.** Streamable HTTP, SSE and stdio are all supported.
- **OAuth.** `authProvider` takes an `OAuthClientProvider`: "The transport attaches tokens, refreshes them, and retries on 401." There is a caveat: "for redirect flows, construct the `StreamableHTTPClientTransport` yourself… call `finishAuth(code)` in the OAuth callback route."
- **Tool list changes.** 1.x handles `notifications/tools/list_changed` and drops its cached definitions (`src/client.ts:360`). 0.2.3 does not.
- **Resources and prompts.** Both are supported (`mcpResourceToContentPart`, `mcpPromptToMessages`).
- **Tool policy.** Only 1.x has `toolFilter` and `needsApproval` per client. The skill warns: "Annotations are server-declared hints. For an untrusted server, use a `toolFilter` list of names."
- **Approval of server tools in 0.40.** It works today. `tool-calls.js:472-515` pauses a server tool marked `needsApproval` until the next request carries `approval_<id>`.
- **OpenRouter has no server-side MCP for chat completions.** Its MCP package runs in the caller's process ([docs](https://openrouter.ai/docs/agent-sdk/call-model/mcp-tools): `@openrouter/mcp` "connects to a remote Model Context Protocol server"). In its raw example the app runs the calls itself: "Run each requested tool on the MCP server and send the result back."

## 2. Where the client runs: the server

Reasons:

- TanStack says its MCP client is server-only.
- MCP tools would run inside the server's own agent loop, as `web_search` already does (`index.ts:1297`), so no round trip to the phone. Every device tool call costs a fresh request that re-sends the whole conversation (`tool-loop.ts`: "14.6 million prompt tokens"). MCP calls would avoid that.
- The phone can sleep or be offline mid-turn, and a server call is unaffected.
- The router (item 1) and the meter both live on the server.

The cost is that the server becomes a token vault. Mitigations:

- Encrypt tokens with a key that is not in the database.
- Ask for the narrowest scopes.
- Revoke at the provider when a reader disconnects.
- Purge on account deletion.

## 3. Auth

**The MCP spec (2026-07-28)** ([authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization)):

- "MCP servers **MUST** implement OAuth 2.0 Protected Resource Metadata (RFC9728)".
- Clients "**SHOULD** support OAuth Client ID Metadata Documents". "Dynamic Client Registration is deprecated and retained for backwards compatibility".
- PKCE is required, and the `resource` parameter "**MUST** be included in both authorization requests and token requests".
- "MCP clients **MUST NOT** send tokens to the MCP server other than ones issued by the MCP server's authorization server."

`@modelcontextprotocol/client` 2.5.0 supports `clientMetadataUrl`, so we can publish a client ID metadata document.

**What the three servers offer** (live `.well-known` checks, 2026-12-10):

| Server | Authorization server | Registration | Revocation endpoint |
|---|---|---|---|
| Buffer `mcp.buffer.com/mcp` | `auth.buffer.com` | Dynamic registration (`/reg`), S256 | `/token/revocation` |
| TradingView `mcp.tradingview.com/mcp` | `www.tradingview.com` | Dynamic registration (`/mcp/oauth/register`) | `/mcp/oauth/revoke` |
| Google Calendar `calendarmcp.googleapis.com/mcp` | `accounts.google.com` | **None**: needs a pre-registered client | `oauth2.googleapis.com/revoke` |

**Mobile flow** (the server is the OAuth client, so the app never sees a token):

1. The app calls `POST /connectors/:id/start`. The server discovers the provider, registers or uses its client ID, stores the PKCE verifier and state, and returns the authorization URL.
2. The app opens `WebBrowser.openAuthSessionAsync(url, 'opencitadel://connectors')`. `expo-web-browser ~57.0.2` is already installed; `expo-auth-session` is not needed.
3. The provider redirects to `GET /connectors/callback` on the server. The server checks `state` and `iss`, exchanges the code (`finishAuth`), stores the tokens, and replies with a 302 to `opencitadel://connectors?ok=<id>`.
4. Because the scheme varies by build, carry the build's scheme in `state`: `opencitadel-dev`, `opencitadel-preview` or `opencitadel`, per `app.config.js:91`.

**Storage:**

- One table, `mcp_connections`. Tokens are sealed with AES-256-GCM under `CONNECTOR_TOKEN_KEY`, an environment variable in Coolify, with a key version kept for rotation.
- Refresh happens inside `OAuthClientProvider.saveTokens`.
- Disconnecting calls the provider's revocation endpoint, then deletes the row.
- Add the table to `deleteAccountData` (`server/src/db.ts:980`), and revoke tokens first. The app's `src/services/account-delete.ts` needs no change.
- Correction to the brief: the server database is **libsql/SQLite with raw SQL** (`server/src/db.ts:1`), not Postgres/drizzle. Drizzle is only in the app.

## 4. The named connectors

- **Google Calendar: feasible, with paperwork.** It is official and remote. Google's docs say: "Google Calendar offers a remote Model Context Protocol (MCP) server". It needs our own Cloud project with the Calendar MCP API enabled, and an OAuth client marked "Use this client for an AI-powered agent" ([configure](https://developers.google.com/workspace/calendar/api/guides/configure-mcp-server)).
  - Tools: `list_events`, `search_events`, `get_event`, `list_calendars`, `suggest_time`, plus the writes `create_event`, `update_event`, `delete_event`, `respond_to_event`.
  - Calendar scopes are **sensitive, not restricted**. That means verification but no CASA security assessment ([Nylas guide](https://developer.nylas.com/docs/provider-guides/google/google-verification-security-assessment-guide)). Confirm the classification in the console.
  - Google lists what verification needs: a privacy policy that "must disclose the manner in which your application accesses, uses, stores, or shares Google user data", a demo video, and a justification for each scope. It "can take up to 10 days" ([Google](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification)).
  - Start read-only (`calendar.events.readonly`, `calendar.calendarlist.readonly`). Add `calendar.events` when writes ship.
- **Buffer: feasible now.** It is official. Buffer's page says: "Buffer runs a remote MCP server at `https://mcp.buffer.com/mcp`"; "Most AI tools connect over OAuth" ([Buffer](https://developers.buffer.com/guides/integrations/mcp.html)).
  - Analytics: `get_aggregated_post_metrics`, and `list_posts` with `includeMetrics`.
  - Writes: "create_post, edit_post, delete_post, create_idea and the template write tools change your data."
  - Scopes are fine-grained (`posts:read`, `insights:read`, …).
- **TradingView: no.** The official MCP server exists (beta, OAuth 2.1, paid plans, 10–500 calls a day), but its terms rule this use out ([docs](https://www.tradingview.com/mcp/docs)): "Personal use only… don't connect it to a bot or app that other people can use", and "don't put it into a product, report, newsletter, signal service, website or app." Community servers scrape private endpoints; avoid them.
  - Alternatives:
    - Alpha Vantage has an official remote MCP server, authenticated with an API key in the URL.
    - Financial Datasets has an official MCP server.
    - Longbridge is OAuth 2.1, but it is a broker.
  - In every case the redistribution licence must be checked before shipping.

## 5. Curated or open: curated in v1

- **Prompt injection and changed tools.** Tool descriptions and results from an open server are untrusted text that goes straight into Samwell's context. A curated catalog pins the tool names, descriptions and schemas we ship, so a server that changes its descriptions does not reach the model. Results get a size cap and are framed as data.
- **SSRF.** A pasted URL makes our server fetch arbitrary hosts, including Coolify-internal addresses and the shared Cloudflare tunnel. A curated list removes that risk. Pasted URLs (v2) would need HTTPS only, public addresses after DNS resolution, no redirects to private ranges, and a response size cap.
- **Cost.** Unknown servers bring an unknown number of tools.
- **App review.** Apple's guideline 5.1.2(i) (November 2025) requires apps to "disclose and obtain users' permission before sharing personal data with third-party AI" ([TechCrunch](https://techcrunch.com/2025/11/13/apples-new-app-review-guidelines-clamp-down-on-apps-sharing-personal-data-with-third-party-ai)). A named catalog with a consent card for each connector is easy to review. An open field is not.
- **Support.** With a catalog, three known servers can fail. With an open field, any server can.

**v1 scope:** Buffer (read and write), Google Calendar (read first), connect and disconnect, approval on every write, and signed-in accounts only.

**Privacy copy:** the consent card says plainly that what Samwell sends to Buffer leaves zero data retention: "Samwell's thinking stays private. What he sends to Buffer is kept by Buffer."

## 6. Tool budget

- **Measured.** Samwell's 57 unique tools serialise to 41,964 characters, about **10.5k tokens**, or about 184 tokens a tool. Method: `z.toJSONSchema` over the shared definitions, divided by 4. The script is in the scratchpad.
- **Estimate for 20 MCP tools.** Third-party descriptions run longer, so 20 tools at 200–300 tokens each is **4–6k extra tokens on every request**. That is a 40–60% larger tool block, re-sent on every device-tool round trip.
- **Effect on the cache.** Tools sit ahead of the system prompt, so a reader's personal tool set changes the prefix. The first request after a change misses the cache; later requests cache again. A cached read is roughly 10% of the input price, so it is affordable, but it is not free.
- **Plan:**
  1. Mark every connector tool `lazy: true`. The model then sees only the names, through `__lazy__tool__discovery__`, and "Once discovered, a tool stays available for the conversation" (`ai-core/tool-calling/SKILL.md`).
  2. Offer only connectors the reader has connected and switched on.
  3. Use `lazyToolsConfig: { includeDescription: 'first-sentence' }`.
  4. In the catalog, allowlist about 5–8 tools for each connector rather than the full set.

  That cuts the cost from about 5k tokens to about 100–200.
- **Router overlap.** A request with tools filters out models that cannot call tools, and a smaller, stable list helps the router. When a reader has connectors switched on, the router must keep `zdr: true` and require tool support.

## 7. Confirmation before side effects

- Read tools run without asking. Write tools get `needsApproval: true`, set from **our catalog**, not from the server's annotations.
- 0.40 already pauses server tools that need approval and emits `approval-requested`. The app's `cloud-chat.ts` queue and `components/approval-sheet.tsx` drain it, so a Buffer post reuses the same sheet.
- The sheet should show who receives the data and the exact content: "Post to Buffer: …", "Add to Google Calendar: …".
- Leave `parallelToolCalls: false` as it is.

## 8. Billing

Connectors go on every plan, with no gate. Tool tokens and results are already metered as neurons through `meterStream`. The connector calls themselves cost us nothing, and `TOOL_LOOP_CEILING` with `maxIterations` caps runaway loops. Raise `maxIterations` by about 2 when connectors are on.

## 9. Implementation outline

**Shared (`packages/samwell-shared/src/connectors.ts`)**
- `CONNECTOR_CATALOG`: id, label, url, scopes, a short privacy line, and for each allowed tool its name, pinned `toolDefinition` and a `writes` flag.
- `ConnectorStatus` type.
- `CONNECTOR_TOOL_PREFIX` naming (`buffer_create_post`).

**Server**
- `server/src/db.ts`: a `mcp_connections` table with `account_id`, `connector_id`, `enabled`, `client_info_json`, `tokens_sealed`, `key_version`, `scopes`, `created_at`, `updated_at`, and the primary key `(account_id, connector_id)`. Add a `mcp_oauth_pending` table (`state`, `verifier`, `iss`, `return_scheme`, `expires_at`) and the rows for `deleteAccountData`.
- `server/src/connectors/` (a folder):
  - `seal.ts`: AES-GCM.
  - `oauth-provider.ts`: an `OAuthClientProvider` backed by the database.
  - `client-pool.ts`: connects only when a tool is first called, closes in middleware `onFinish`/`onAbort`/`onError`.
  - `tools.ts`: catalog definitions turned into `.server()` tools that call the MCP server, with result caps.
  - `routes.ts`: `GET /connectors`, `POST /connectors/:id/start`, `GET /connectors/callback`, `PATCH /connectors/:id` (on or off), `DELETE /connectors/:id` (revoke, then delete).
- `server/src/index.ts`: in `/chat/http`, append `...connectorTools` after `webTools` (`index.ts:1297`), adjust `maxIterations`, and add one persona line naming the connected services. Signed-in accounts only (not `guest-identity`).
- `server/src/offered-tools.ts`: keep connector tools out of `offeredClientTools`. They are server tools, so no client declaration is needed. Older builds can still get them, but they need the app to handle approval only, which it already does.

**App**
- `src/features/connectors/` with:
  - `components/connector-card.tsx`, `connector-consent-sheet.tsx`, `connector-list.tsx`;
  - `hooks/use-connectors.ts` (queries and mutations) and `use-connect-flow.ts` (`openAuthSessionAsync` and toasts on failure);
  - `utils/`.
- `src/query-manager/connectors/` with `keys.ts` and `options.ts`.
- `src/services/connectors.ts`: the network calls.
- `src/features/settings/utils/panes.ts`: add `'connectors'` to `SETTINGS_PANES`, with a row in `samwell-section.tsx`. Load `open-citadel-design` first.
- The approval-sheet copy for connector tools, in `cloud-chat.ts` labels such as "Waiting for your OK…".
- Icons come from `@/components/icons`.

**Overlaps**
- **Router (item 1):** the TanStack version decision, tool-capable and ZDR filtering, and the lazy tools keeping the prefix stable.
- **Attachments (item 2):** both may add server tools, MCP resource content parts (`mcpResourceToContentPart`) and result-size caps. Share one cap helper and one approval and consent pattern.
