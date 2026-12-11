# W1 report: one router for every plan

Branch `dr-33-m/w1-router`. Done and committed. Nothing pushed or deployed, and
no OpenRouter request that costs money was made. G1 is merged in.

## Before shipping: your steps

1. **Run the live probe** (a few US cents). Nothing about the router has been
   seen against the real service.

   ```bash
   OPENROUTER_API_KEY=sk-or-... node docs/1.7.0-workers/reports/W1-probe-router.mjs
   ```

   It prints a verdict for each question:
   - **B:** does a lower `max_price` make the router pick a cheaper model, or
     refuse? The server works either way.
   - **C:** does the server recognise the refusal? If it says **WOULD NOT
     RETRY**, `isPriceRefusal` in `server/src/chat/price-fallback.ts` needs
     changing before release.
   - **D, E:** does `parallel_tool_calls: false` hold?
2. **OpenRouter privacy:** set "ZDR only" at
   https://openrouter.ai/settings/privacy. Without it `zdr: true` also admits
   endpoints that keep prompts for safety review, and the app's "None of his
   brains keep what you send" is not yet true.
3. **OpenRouter Routing page** (https://openrouter.ai/settings/routing), in the
   workspace the server's key belongs to, Auto Router section: set the cost
   preference to **medium**. Set no allowed models. The SDK cannot send this
   with a request.
4. **Send OpenRouter support** the question drafted in `V1.7-PLAN.md` section 1
   (is the router's own decision step zero retention?).
5. **Server environment:** nothing new is required. `ONBOARDING_MODEL_ID`, if
   set, still decides the introduction's model; unset it to put onboarding on
   the same model as the other background jobs. `UTILITY_MODEL_ID` is optional
   (default `z-ai/glm-5.3-flash`). Check `TRANSCRIBE_ALLOW_RETENTION` is unset.

## Commits

| Commit | What |
|---|---|
| `5c2cafe` | Server and shared: the router, `max_price`, metering, background jobs, router log, the `samwell-brain` chunk. The app does not type-check at this commit |
| `ee231dc` | App: the brain is named in the thought sheet, and kept with the reply |
| `9de1862` | App: the brain picker and thinking budget removed |
| `9757cdd` | Merge of the integration branch (G1, Expo SDK 58). No conflicts |
| the last one | This report and the probe |

## `max_price`: what was found

- **The SDK sends it.** Recorded against a stubbed upstream with
  `@tanstack/ai-openrouter` 1.2.0, the body carried
  `"provider": { "max_price": { "prompt": 1.25, "completion": 6 }, "zdr": true }`,
  with `session_id` and `cache_control` beside it. The route tests now hold
  that.
- **How the router uses it is not settled.** The docs say only that it
  ["filters the endpoints of whichever models the router resolves"](https://openrouter.ai/docs/guides/routing/routers/auto-router#pricing).
  It may steer the pick to a cheaper model, or filter after the pick and refuse
  although cheaper models exist.
- **Built for both** (the coordinator's call). A refusal (404, or a message
  naming the max price) is sent once more to the server's own model, with
  `zdr: true`, the same tools and session, and no ceiling. The reader sees an
  answer. Each retry logs a `price_retry` line. Both behaviours are tested.

### The ceiling

Half of what is left may go on reading the request and half on a 2,000 token
reply, the same on every plan (`chat/price-ceiling.ts`). For a typical turn:

| Neurons left | Max $/M in | Max $/M out | In reach |
|---|---|---|---|
| 2,500 | 78 | 500 | everything |
| 250 | 7.8 | 50 | everything, Opus included |
| 50 | 1.56 | 10 | the light ones: Haiku, Luna, GLM, DeepSeek |
| 20 | 0.62 | 4 | the light ones |
| 1 | 0.03 | 0.2 | nothing, so the retry answers |

## How the rest works

- **Request** (`chat/model-request.ts`, still the one builder):
  `openrouter/auto`, no `models` array, no plugins, `zdr`, `session_id` as a
  SHA-256 of account and thread, top-level `cache_control`. No `reasoning`
  field: the router picks the effort, and OpenRouter returns reasoning by
  default.
- **Context budget: 60,000 tokens of conversation.** The model is unknown when
  the request is built. 60,000 was already what bound every model in the old
  catalogue; with prompts, tools and a reply it fits well inside 128,000, and it
  also bounds what a switch of model costs in cache rebuilding.
- **Metering:** a turn needs 1 neuron to start. It is charged `usage.cost`
  summed over steps plus web searches; with no cost, the served model's rates;
  with an unknown model, the dearest rates among the server's own model rows
  (not OpenRouter's whole list, whose top end is far dearer). If any step lacks
  a cost, the whole turn is priced from tokens. The balance stops at zero and
  the ledger still sums to it. A reader at 0 gets the 402 with the upgrade
  offer. A free approval request is still free.
- **Served model** is recorded on the usage event. A failed turn, or one that
  only passed on an approval, keeps `openrouter/auto`.
- **Background jobs** (titles, tags, takeaways, journal, compaction summaries,
  speaker names) run on `z-ai/glm-5.3-flash`, with `zdr`. The same model takes
  the price retry, so a configured one is refused if it cannot call tools or
  read images.
- **Router log:** one `[Router]` line per request with served model, cost,
  prompt and cached tokens, reason, candidates, and a session prefix. No
  message content.
- **`cost_tier` and `excluded_models`:** this SDK version drops both (the
  recorded body held `"plugins": [{ "id": "auto-router" }]` only). Hence step 3.
- **`parallelToolCalls: false`** is on the wire, but `openrouter/auto` does not
  list it as a supported parameter, and neither do Claude Haiku, Sonnet or Opus
  5.5, GPT-6.1 Sol or Grok 4.7. So it is probably already ignored for those
  today. Probe D and E check it. If it does not hold, two device tools can run
  in one batch, which `chat-tools.ts` was not written for.

## What the reader sees

- The brain icon under a cloud reply opens "Thought for 8 seconds with Claude
  Sonnet 5.5", or "Answered with Claude Haiku 5.5". The name is not on screen
  until the tap. It survives reopening the chat.
- Settings > Samwell > Cloud: TUNE and CHANGE are gone; the card says "He picks
  the best brain for each message."
- The toolbox's Brain tile shows only on-device.
- Samwell's app guide no longer implies a choice of cloud model.

## Files deleted

`server/src/fallback-models.ts`, `server/src/credit-turn.ts` and their tests.
`src/features/settings/components/cloud-model-sheet.tsx`, `brain-row.tsx`,
`cloud-tune-sheet.tsx`, `utils/brain-tiers.ts` and its test.
`src/features/chat/hooks/use-brain-name.ts`.

## Evidence

After the merge:

- `tsc --noEmit`: 2 errors, both baseline.
- `vitest run`: 2,115 pass, 1 fails (the baseline `tts-route` one).
- `eslint src server/src packages`: 103 errors, the baseline. Changed files
  were clean before the merge.
- `pnpm server:build`: clean. No import cycles in the touched folders (run after
  the merge).
- The server booted on a fresh database and on one made with the old
  `min_plan` column.
- New tests: `server/src/__tests__/chat-router.test.ts` drives `/chat/http`
  with only OpenRouter faked (request options, both ceiling behaviours,
  charging, zero balance, overshoot, the brain chunk, the log);
  `price-ceiling`, `charge`, `price-fallback`, `model-directory`;
  `src/utils/__tests__/reply-thought.test.ts`; and the brain from the stream to
  what the app stores, in `cloud-turn.test.ts`.
- Nothing reads the removed picker or budget. This finds only cloud **voice**
  and transcription uses of `defaultModelId` and `minPlan`:

  ```bash
  grep -rnE "cloudModelId|cloudThinkingBudget|thinkingBudget|reasoningEffort|CloudModelSheet|CloudTuneSheet|brainTiers|BrainRow|useBrainName|healSelectedModel|PlanModel\b|modelsForPlan|minPlan|DEFAULT_CLOUD_MODEL_ID|defaultModelId" src server/src packages/samwell-shared/src
  ```

## Not verified

- Any live OpenRouter call: the ceiling's behaviour, the refusal's real status,
  parallel tool calls, the router metadata's real shape (built from the docs),
  whether reasoning text arrives from the router's picks, whether Claude's
  cache hits.
- Anything on a device or emulator. None of the changed UI has been seen.
- A `docker build`.

## For the merge, and the next workers

- **W3:** `chat/model-request.ts` says where the image constraint goes
  (`modelOptionsFor`, which builds both the router request and the retry). The
  retry model can already see images.
- **W4:** `chat/tools.ts` and `chat/prompts.ts` are untouched. In
  `chat/route.ts` the admission and model steps changed; `meterStream` now takes
  `(stream, run, billing)`. `db.ts` lost the default-model and forecast code,
  `index.ts` the model tiers. In `cloud-chat.ts`: a new `onBrain`, and
  `modelId` and `thinkingBudget` gone.
- `src/features/billing/` was not edited; `cloud-panel.tsx` and
  `thought-sheet.tsx` import its `ROUTER_LINE`.
- `server/src/billing.ts` `settleCredits` now floors every debit at zero, read
  aloud and transcripts included.
- Stale, not mine to edit: `scripts/register-cloud-models.sh` still sends
  `minPlan` (ignored), and W2's messages-per-plan ranges are guesses to revisit
  from the `[Router]` costs.
- **Flaky before this work:** `cloud-turn.test.ts`, "pauses a model that keeps
  asking for the same thing". It failed 5 of 8 runs on the untouched base.
- **This machine's `/tmp` ran out of inodes** during the work; tests fail with
  `ENOSPC` until it is cleared. I ran them with `TMPDIR` elsewhere.

## Tests for you, on a preview server and a device

Deploy a preview server from this branch and point a development build at it.

1. `curl <server>/health` shows `routerModel: openrouter/auto` and
   `utilityModel`.
2. Ask something quick, then something hard. Tap the brain under each reply:
   it names a model, with the thinking time if there was thinking.
3. Close the app, reopen the chat: both still say it.
4. In the server log, each turn has a `[Router]` line. Check the neurons spent
   against OpenRouter's activity page (dollars ÷ 0.0008, rounded up).
5. A few messages into one chat, look for `cached=` above zero on a Claude
   turn, and count how often `served=` changes.
6. Set a test account's balance to 20: he still answers, on a light model. Set
   it to 1: he still answers (look for `price_retry`). Set it to 0: the toast
   says you are out of Neurons and offers more, not "went round in circles".
7. Ask for something that needs a library lookup, a web search and a delete
   (allow it): all three work, whichever model answers.
8. Settings > Samwell > Cloud shows the one BRAIN line; the Samwell toolbox has
   no Brain tile. Switch to on-device: the tile and the picker are back, and an
   on-device thought sheet still reads "Thought for N seconds".
9. Compass, a new chat's title, tag suggestions and a finished goal's takeaway
   all still work. Run onboarding on a fresh account.
