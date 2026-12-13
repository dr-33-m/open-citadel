# Samwell Cloud Server

Hono + TanStack AI endpoint for Samwell Cloud. The mobile app streams to this
server; this server owns the OpenRouter API key, decides how each request is
routed, and charges neurons for what it cost.

## Environment

Copy `.env.example` to `.env`:

```bash
cp server/.env.example server/.env
```

Set at least:

```env
OPENROUTER_API_KEY=sk-or-...
PORT=8787
DATABASE_URL=file:./samwell-cloud.sqlite
LOGTO_ENDPOINT=https://your-tenant.logto.app
```

`LOGTO_ENDPOINT` is what every metered route verifies its caller against.
Samwell Cloud runs on accounts: there is no anonymous path, and a request
without a valid Logto access token for the Samwell API resource is a 401.

### Deleting an account

`DELETE /account` empties this server's rows for the caller, forgets their
RevenueCat customer, and deletes their Logto user. The last step needs
credentials of its own: create a machine-to-machine application in the Logto
console, give it the Logto Management API role, and set `LOGTO_M2M_APP_ID` and
`LOGTO_M2M_APP_SECRET`. `/health` reports `deletionReady` so the setup can be
checked from outside, which matters because App Store guideline 5.1.1(v) makes
the app's Delete account button a condition of review.

**Deploy this before shipping an app build that expects it.** The two halves
changed together: the app stopped sending `x-samwell-device-id` and started
sending `Authorization`, and a server still on the old build rejects every one
of those as a missing device header. There is no version in which both work,
so the server goes first.

## Run

```bash
pnpm --filter samwell-cloud-server start
```

## Docker / Coolify

This repo includes a root `Dockerfile` for deploying the server from the repo
root while still including `packages/samwell-shared`.

Coolify settings:

```txt
Build Pack: Dockerfile
Dockerfile Location: /Dockerfile
Port: 8787
Health Check Path: /health
```

Environment:

```env
OPENROUTER_API_KEY=sk-or-...
PORT=8787
DATABASE_URL=file:/data/samwell-cloud.sqlite
SAMWELL_ALLOWED_ORIGIN=*
LOGTO_ENDPOINT=https://your-tenant.logto.app
OPENROUTER_HTTP_REFERER=https://your-domain.com
OPENROUTER_APP_TITLE=Open Citadel
```

Attach persistent storage:

```txt
Mount path: /data
```

The Docker image defaults `DATABASE_URL` to
`file:/data/samwell-cloud.sqlite`, so the `/data` mount keeps usage counters
across deploys. You can override it in Coolify if you move the database.

The mobile app endpoint is managed internally by the app build. Users should
not be able to edit the Samwell Cloud URL in Settings.

For a test Android build after Coolify deploys, bake the HTTPS backend URL into
the app config:

```bash
SAMWELL_CLOUD_URL=https://your-coolify-domain.example \
LOGTO_ENDPOINT=https://your-tenant.logto.app \
LOGTO_APP_ID=your-native-app-id \
  eas build -p android --profile preview
```

`LOGTO_ENDPOINT` and `LOGTO_APP_ID` are the app's half of the account. Neither
is a secret — a native app is a public OIDC client — and a build made without
them simply has no account: the Profile shows no account card and Grand Maester
Samwell says he cannot be reached.

For remote EAS builds, you can also set `SAMWELL_CLOUD_URL` as a plain EAS
environment variable in the matching `preview` or `production` environment.
Do not store `OPENROUTER_API_KEY` in Expo/EAS app config; it belongs only in the
Coolify server environment.

For local Expo/dev-client runs, copy the root `.env.example` to `.env` and
fill it in once. Expo loads `.env` before evaluating `app.config.js`, so
`pnpm start` needs no prefix after that. `.env` is gitignored, which is the
point: this repo is public, and while none of these values are secrets (they
all ship in the APK, and a native OIDC app is a public client), they name
self-hosted infrastructure that is worth not advertising.

Or pass them inline:

```bash
SAMWELL_CLOUD_URL=https://your-coolify-domain.example \
LOGTO_ENDPOINT=https://your-tenant.logto.app \
LOGTO_APP_ID=your-native-app-id \
  pnpm start
```

## Logto

One Native application, plus one API resource with the identifier
`https://api.open-citadel.online` (the value of `SAMWELL_API_RESOURCE` in
`packages/samwell-shared`). The resource is what makes Logto issue a JWT this
server can verify by itself; without one the access token is opaque and only
Logto can read it.

It is `api.open-citadel.online` rather than whatever host the server answers
on today, and that is deliberate. Nothing fetches a resource indicator — it is
compared as a string — but it is written into every token already issued and
registered by hand in the console, which makes it the one value here that is
genuinely awkward to change. Naming the official domain now means moving the
server costs a `SAMWELL_CLOUD_URL` and nothing else: no new API resource, no
re-registration, no window where issued tokens name the wrong audience.

The resource needs **no permissions**. This server authorises on identity, not
on scope: it checks the signature, the issuer, the audience and the expiry, and
nothing reads the `scope` claim. A permission would only matter once something
here refuses a token for lacking it, and a permission that is defined but not
granted through a role does not appear in the token anyway — so adding one now
buys nothing and can only lock people out later. The credit redesign is the
point to add one, alongside whatever checks it.

Register a redirect URI per build variant, since each has its own scheme:

```txt
opencitadel://callback
opencitadel-dev://callback
opencitadel-preview://callback
```

Sign-in experience is console configuration and nothing in the app decides it:
identifier `Email address`, with `Password` and `Verification code` enabled.

The sign-in page's own styling lives at `branding/logto-sign-in.css` -- paste
it into `Sign-in & account > Branding > Custom CSS`. It is a second copy of the
dark palette in `src/theme.css`, so the two move together or they drift; the
header of that file says which tokens it mirrors.

## Endpoints

Every route below that spends money or counts against an allowance takes
`Authorization: Bearer <logto access token>`, and answers 401 without one.
`/health` and `/models` are open.

- `GET /health` — reports `chatReady` and `accountsReady`, which are just
  "is `OPENROUTER_API_KEY` set" and "is `LOGTO_ENDPOINT` set". Worth curling
  after a deploy: without the second one every metered route answers 500, and
  nothing else says so. Also `routerModel`, `utilityModel` and
  `onboardingModel`.
- `GET /models`
- `GET /usage`
- `POST /chat/http`
- `POST /chat/title`
- `POST /tags/suggest`
- `POST /compass/takeaway`

`POST /chat/http` returns TanStack AI's newline-delimited AG-UI event stream for
`xhrHttpStream()`.

## Routing

A chat turn goes to OpenRouter's Auto Router (`openrouter/auto`), which picks a
model and a reasoning effort for every request. Nobody chooses a model, and
every plan gets the same ones; plans differ in how many neurons they give. Each
request asks for zero data retention and carries a price ceiling worked out
from the reader's balance. If nothing qualifies under the ceiling, the request
is sent once to the server's own model. A turn is charged what OpenRouter says
it cost. See `src/chat/`.

The OpenRouter account itself has to be set up too:

- Privacy: **ZDR only** (https://openrouter.ai/settings/privacy).
- Routing page, Auto Router section: cost preference `medium`
  (https://openrouter.ai/settings/routing). The SDK cannot send it with a
  request.

Every turn logs a `[Router]` line (served model, candidates, reason, cost), and
a `price_retry` line when the ceiling was refused. Neither logs what was said.

The server's own jobs (chat titles, tags, takeaways, the journal, compaction
summaries, speaker names) run on one fixed model: `UTILITY_MODEL_ID`, or a
`utility_model_id` row in `server_settings`, or `z-ai/glm-5.3-flash`.

## Admin

Admin routes are guarded by `x-admin-key` against `ADMIN_API_KEY`. The server
keeps a row per model it needs a price or a name for before OpenRouter's list
has been read; the dearest of them is what an unpriced answer is charged at.
Labels, context windows, capabilities and prices are pulled from OpenRouter, so
the admin sends only an identifier.

- `POST /admin/models` with `{"id": "z-ai/glm-5.3-flash"}`
- `PATCH /admin/models/:id` re-pulls a stored model's metadata
- `DELETE /admin/models/:id` retires a model
