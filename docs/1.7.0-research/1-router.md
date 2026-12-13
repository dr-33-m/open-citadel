# 1.7.0 item 1: one router for every plan (research)

Checked 2026-12-10 against live OpenRouter docs (`.md` twins of each page), `GET /api/v1/models`, `GET /api/v1/endpoints/zdr` (1,045 endpoints), and the installed `@tanstack/ai-openrouter` 0.15.8 and `@openrouter/sdk` 0.13.20.

## Recommendation

Use **`openrouter/auto`** (the Auto Router) for reader chat and Compass. Configure it like this:

- `modelOptions.plugins: [{ id: 'auto-router', allowedModels: [...allow-list] }]`. On Auto, `allowed_models` is a **hard** restriction.
- `provider: { zdr: true }`, kept as it is.
- `sessionId`: an opaque hash of the thread id, so cache and model stay sticky.
- No `models` fallback array.
- Top-level `cacheControl: { type: 'ephemeral' }`, so Claude picks can cache.
- Settle each turn on OpenRouter's `usage.cost`, not on the catalogue price.

Set `cost_tier` (start with `medium`) and any `excluded_models` on the workspace **Routing page** with "prevent overrides" on. The SDK that TanStack pins drops those two fields from a request (finding 4).

"Jev router" is real. It is `typesafe/jev-router`, and Jev is also the engine *inside* the Auto Router. Do **not** use the standalone Jev Router. Its allow-list is only a preference: when the list leaves no routable model, it routes outside the list.

### Decisions and unknowns for the owner

1. **ZDR of the routing decision is not stated anywhere.** Auto sends the conversation to a decision model (Jev, by TypeSafe). TypeSafe's Jev endpoint *is* on the ZDR list with `safety_retention: false`. But the ZDR page says enforcement "does not apply to plugins", and Auto is configured as a plugin. Get written confirmation from OpenRouter support before shipping.
2. **Account privacy setting.** On self-serve accounts, `zdr: true` *also admits "Safety Retention" endpoints* unless the account is set to **ZDR only**. This probably already applies today: `openai/gpt-6-luna-pro` has 4 endpoints on the ZDR list, and only Azure is strict. Set both groups to "ZDR only" at https://openrouter.ai/settings/privacy.
3. **Frontier models on a $6 plan.** If the router switches a 100k-token thread to Opus 5.5, that one message costs about $0.40–0.50 uncached, roughly a quarter of Maester's $2 monthly AI budget. The existing 50% turn ceiling bounds it. Choose one: cap with `provider.max_price`, leave Opus out, or accept it.
4. **Reader's "thinking budget".** With a router this becomes a hint only, because the router picks the reasoning effort. Keep it or remove it.
5. **Cache writes.** Today the reader is never charged for cache writes. Settling on `usage.cost` would include them (1.25x input on Claude and GPT-5.6+). This is the honest figure, but it is a policy change.

## Findings

### 1. The routers

Source: https://openrouter.ai/docs/guides/routing/routers/overview.md

| Router | Slug / plugin | Optimises for | Allow-list | Fee | Notes |
|---|---|---|---|---|---|
| Auto | `openrouter/auto` / `auto-router` | "general purpose … mixed traffic, apps, and agents" | `allowed_models` is "a hard restriction"; also `excluded_models`, `cost_tier` low/medium/high | "no additional fee" | GA. `openrouter/auto-beta` (plugin `auto-beta-router`) is "the experimental release channel" |
| Auto Code | `openrouter/auto-code` | "pass rate, speed, and cost per solved task" | same hard lists | none | coding-tuned |
| Jev Router | `typesafe/jev-router` / `jev-router` (alias `decisions-router`) | Jev picks model + effort | `models`/`allowed_models` are "include preferences with fallback, not hard allowlists" | none | "Do not use an include list to enforce an author restriction" |
| Free | `openrouter/free` | zero cost, random free model | none | free | not for production |
| Pareto | `openrouter/pareto-code` / `pareto-router` | coding score tier, cheapest in tier | `min_coding_score` only | none | text only |
| Fusion | `openrouter/fusion` | multi-model deliberation with web search | panel config | panel + analyst calls | the panel uses web tools (third parties) |
| Switchyard | `nvidia/switchyard` / `switchyard-router` | two-tier efficient/capable | up to 3 named `models` | judge calls billed separately | the judge is `google/gemini-3.5-flash-lite` by default |

- **The link between Auto and Jev.** The benchmarks page says "Auto Router is now powered by Jev Router" (https://openrouter.ai/benchmarks/routers, run of 2026-12-03). The Auto page also says its decisions appear in "the `jev-router` stage".
- **Benchmark results.** On Tau3 Banking (an agentic tool-use test), Auto (medium) scored 53.1% at $0.60 per task. Opus 5.5 high scored 42.3% at $0.98, and every Switchyard pairing scored lower than Auto.
- **Latency.** No router documents a latency figure. Auto only says "A fast decision model rates eleven aspects of the request in one call". Switchyard's judge "usually adds less than a second". Measure this on device.

### 2. Zero data retention

- **What the docs say.** Auto's step 1 is "Narrow the model pool. Guardrails, zero data retention, model capabilities…". So `provider.zdr` filters which models can be picked.
- **The decision model.** The router itself uses Jev. From https://openrouter.ai/docs/guides/community/jev.md: "OpenRouter routes your request to TypeSafe". `endpoints/zdr` lists `TypeSafe | typesafe/jev-1.14-20261014` with `safety_retention: false`.
- **The caveat.** Nothing states that the router's own decision call is bound by ZDR. https://openrouter.ai/docs/guides/features/zdr.md says: "ZDR enforcement only applies to provider routing for inference requests. It does not apply to plugins…". This is the hard-requirement risk (decision 1).
- **Safety Retention.** Same page: "If you haven't chosen, self-serve accounts allow Safety Retention", and `zdr: true` "follows the same account and guardrail choice" (decision 2).
- **Caching.** The same page says in-memory prompt caching is not counted as retention.

### 3. Tools, streaming, reasoning, caching

- **Tools and streaming.** Auto: "Streaming, tool calling, and other standard OpenRouter features work with the selected model", and the pool is narrowed by "model capabilities". Every model on the proposed allow-list supports tools.
- **Parallel tool calls (to verify).** `/models` lists `parallel_tool_calls` for auto-beta, auto-code and jev-router, but **not** for `openrouter/auto`. Check that `parallelToolCalls: false` still holds.
- **Reasoning.** The router chooses the effort. Jev's docs call `reasoning.effort` a hint. `reasoning.max_tokens` returns 400, and we only send `effort`.
- **Switching models.** "Switching models costs extra while the new model rebuilds the prompt cache, so the router is restrained about it. It favors a change in reasoning effort…". Stickiness comes from `session_id` or a message fingerprint, and the caching doc says sticky routing "also reuses the **resolved model** on a best-effort basis".
- **Cost of a switch.** On the forecast turn (12,817 input tokens, 10,611 of them cached), a switch to Sonnet 5.5 costs $0.026 fresh against $0.0055 cached: about 5x for that call.
- **Claude is uncached today.** `index.ts` deliberately leaves Anthropic uncached on `/chat/http`, so any Claude pick runs uncached every call. SDK `ChatRequest.cacheControl` (top-level automatic caching) passes through `modelOptions`. Turn it on.

### 4. Which model answered

- **What OpenRouter returns.** "The response includes the `model` field showing which model was actually used". Router metadata (`X-OpenRouter-Metadata: enabled`) arrives "on the final chunk" and gives `resolved_models` and `reason`.
- **Where TanStack surfaces it.** `node_modules/@tanstack/ai-openrouter/src/adapters/text.ts` sets `lastModel = chunk.model` (line ~731). It emits `RUN_STARTED.model` from the first chunk and `RUN_FINISHED.model: lastModel || options.model` (line ~1098). `strip-to-spec` does not remove it. **`RUN_FINISHED.model` is the resolved model.**
- **What the app sees.** The app should not read it from the client: `ai-client` synthesises a `RUN_FINISHED` with `model: 'connect-wrapper'` (`src/services/cloud-chat.ts:182`). Instead, the server should emit a `CUSTOM` chunk such as `samwell-brain` (`{ modelId, label }`) beside `samwell-credits` in `meterStream`.
- **Model names.** Ids can arrive dated (e.g. `openai/gpt-6-luna-20260922`). Map them to catalogue labels by prefix or canonical id (`model-context.ts`).
- **Several models in one turn.** `asOneRun` keeps the last step's `model`. If a web-search step and the answer ran on different models, report the last one, or collect all of them.
- **SDK gaps.** SDK 0.13.20 `AutoRouterPlugin$outboundSchema` only has `allowedModels`, `costQualityTradeoff` and `enabled`. Zod strips `cost_tier` and `excluded_models`, and `id: 'jev-router'` fails the union. The latest SDK (1.5.204) has `costTier`, but even `@tanstack/ai-openrouter` 1.2.0 still pins 0.13.20. Workarounds:
  - the Routing page (recommended);
  - an `httpClient` hook in `OpenRouterConfig`, which can also add the metadata header;
  - a pnpm override (risky).

### 5. Cost and metering

- **Pricing.** "Routers don't add a routing fee. You pay the standard price of the model that serves the request". `provider.max_price` "filters the endpoints of whichever models the router resolves".
- **Cost on the stream.** `usage.cost` arrives on the stream: `extractUsageCost` puts it on `RUN_FINISHED.usage.cost`, `extractUsage` already reads it as `costUsd`, and `one-run.ts` sums `cost` across steps.

Changes:
- **Settle** (`meterStream`, index.ts ~384–430): charge `costToCredits(summedUsage.cost + extraUsd)`. If `cost` is missing, fall back to the resolved model's catalogue pricing (look up `chunk.model`), and if that is unknown, to the dearest allowed model. Record the resolved `modelId` and its prices on the usage event: `recordUsageEvent` currently stores the requested id, and the price snapshot would be wrong.
- **Estimate and reserve** (~1094–1140): the model is unknown in advance, so price the reservation at the dearest allow-list model, or at a configured "router reserve price". Otherwise a reader near the floor is under-held.
- **`credit-turn.ts`**: no change. It works on credits, not models.
- **`MeteredBilling.pricing`** becomes a fallback only.

### 6. Modalities

- **What the docs say.** Auto rates "whether it needs vision", and the pool is filtered by capabilities. `/models` lists Auto's inputs as text, image, audio, file and video.
- **Not documented:** a guarantee that audio or PDF requests only reach models that accept them.
- **Recommendation.** Narrow `allowedModels` per request from the catalogue `capabilities`:
  - image: models with `vision`;
  - PDF: models with native `file` input (Claude, GPT, Grok). Avoid the `file-parser` plugin, because plugins are outside ZDR;
  - audio: only `xiaomi/mimo-v2.6-flash` and `thinkingmachines/inkling*` take audio under strict ZDR, so transcribing first is safer.
- **Gemini.** Every Gemini model is Safety Retention, so none can be used under strict ZDR.

### 7. Allow-list (strict ZDR, tools, reasoning, cached reads; prices in $/M in/out)

| Model | In/Out | Strict-ZDR endpoints | Input | Note |
|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash-1017 | 0.045/0.25 | 52 | text, image | new, cheapest |
| z-ai/glm-5.3-flash | 0.105/0.34 | 38 | text, image, video | current |
| openai/gpt-6-luna-pro | 0.1/0.5 | 1 (Azure) | text, image, file | current |
| anthropic/claude-haiku-5.5 | 0.1/0.5 | 2 | text, image, file | current |
| deepseek/deepseek-v4-pro-0813 | 0.55/2 | 13 | text | current |
| moonshotai/kimi-k3.1-pro | 0.253/8.1 | 32 | text, image, video | new; replaces kimi-k3 (out now $15.9). Tau3 54.6% |
| openai/gpt-6.1-terra | 1/5 | 1 | text, image, file | new mid tier |
| x-ai/grok-4.7 | 2/6 | 3 | text, image, file | current |
| anthropic/claude-sonnet-5.5 | 2/10 | 2 | text, image, file | current |
| openai/gpt-6.1-sol | 2/10 | 1 | text, image, file | current |
| anthropic/claude-opus-5.5 | 4/20 | 2 | text, image, file | current; see decision 3 |

- **Current catalogue.** All nine catalogue models are ZDR-listed and tool-capable today, but `moonshotai/kimi-k3` has only 23 of its 25 strict endpoints with tools.
- **Exclusions.** Leave out `gpt-6-astra` ($10/$50) and every `-pro` sibling. Use exact slugs (an exact slug "matches every dated revision"), not wildcards.
- **Context window.** The smallest window is Grok's 500k. Use the minimum over the list as the compaction budget.

### 8. Fallbacks

The router returns `resolved_models` "in fallback order" and handles failover itself. Its docs say "Don't combine `openrouter/auto` with another router model". Delete `server/src/fallback-models.ts` and its test, drop `models:` from `modelOptions`, and size `contextTokens` from the allow-list.

### 9. Impact map

**Server**
- `index.ts`:
  - `readModelId`, plan-scoped `planModels`, `pickFallbackModels`;
  - pricing/estimate, `meterStream` settle and brain chunk;
  - `modelsByPlan` in `/health` and preview;
  - admin `/admin/models` `minPlan`.
- `fallback-models.ts` (delete).
- `openrouter.ts`: router config and ZDR comment.
- `db.ts`: `cloud_models.min_plan`, `getDefaultModelIdForPlan`, `resolveModelId`.
- `billing-routes.ts`: `defaultModelId`.
- `model-context.ts`: still refreshes prices and labels.
- `transcribe-production.ts`: uses `getDefaultModelIdForPlan('maester')`.
- `chat-title.ts`, `tags.ts`, `takeaway.ts`, `journal.ts`, `compaction-summary.ts`: these take the client's `modelId` today.

**Shared**
- `models.ts`: drop `minPlan`, `modelsForPlan`, `DEFAULT_CLOUD_MODEL_ID`.
- `billing.ts`: `mostExpensiveModelId`, band multipliers, "nine models" docs.

**App**
- `settings/components/cloud-model-sheet.tsx`, `settings/utils/brain-tiers.ts` and its test, `settings/components/cloud-panel.tsx`, `settings/hooks/use-settings-summaries.ts`.
- `chat/components/brain-sheet-host.tsx`, `chat/hooks/use-brain-sheet.ts`, `chat/hooks/use-brain-name.ts` (now reads the resolved brain from the stream).
- `samwell/components/samwell-sheets.tsx`, `samwell/handles.ts`, `samwell/hooks/use-samwell-brains.ts`, `samwell/hooks/use-samwell-toolbox.ts`.
- `stores/settings.ts` (`cloudModelId`, `setCloudModelId`, maybe `cloudThinkingBudget`), `stores/subscription.ts`, `stores/chat.ts:963`, `stores/onboarding-chat.ts:279`.
- `services/chat-title.ts`, `services/tag-suggest.ts`, `services/goal-takeaway.ts`, `services/journey-writer.ts` (stop sending `modelId`), `services/cloud-chat.ts` (handle `samwell-brain`).
- `hooks/use-observe-context.ts`.
- Billing:
  - `utils/plan-spend.ts` (`planBrains`), `utils/plan-facts.ts`;
  - `hooks/use-plan-info.ts`, `use-plan-offer.ts`, `use-plan-sale.ts`;
  - `components/plan-card.tsx:89` ("N brains to choose from"), `plan-carousel.tsx`, `plan-info-sheet.tsx`, `plan-picker.tsx`, `plan-run.tsx`, `plan-change-view.tsx`, `subscription-management-sheet.tsx`;
  - `services/billing-plans.ts`.
- The thought-process panel: `chat/components/turn-status.tsx` and `transcript.tsx`.
- `chat/hooks/use-samwell-status.ts` refers to local brains only. Only the "CHOOSE A BRAIN" copy for the cloud path needs checking.

**Keep on a fixed, cheap, server-chosen "utility model"** (for example `z-ai/glm-5.3-flash` or `deepseek-v4.1-flash`): chat titles, tags, takeaways, journal, compaction summaries, transcript production, and onboarding (`getOnboardingModelId`, a scripted flow tuned to one model). Reasons:
- these are one-shot structured-output tasks with nothing for a router to decide;
- one fixed model keeps the JSON shape reliable and the cost predictable;
- the router's Jev call adds latency and a second privacy question for nothing;
- the client no longer has a model id to send.

### 10. Voices

- **`voices.ts`.** Set every `minPlan` to `'maester'` in `CLOUD_VOICE_CATALOG`, or drop the field. `voicesForPlan` then returns everything.
- **Default voice.** `defaultVoiceModelId` picks the cheapest in the plan's own band, so it becomes Kokoro for every plan. Decide whether higher plans should default to Gemini.
- **`listeningHours(plan, model)`.** Unchanged. It is already budget ÷ hourly cost.
- **The database.** Production gating lives in the database (`voice-catalog.ts:70`, `min_plan` column, defaulting to `archmaester`), so a seed change alone does nothing. Patch the rows through the admin voice routes or a migration.
- **Server gates.** `tts.ts:95` (`plan_required` 403) and `voice-figures.ts`.
- **App.** Locks in `tts/utils/cloud-voice-cards.ts` (`locked`), `tts/hooks/use-cloud-voice-pane.ts` (`onLockedMaker`), `tts/utils/cloud-voices.ts`, `audiobook/utils/book-voice.ts`, and `billing/utils/plan-spend.ts` (`planVoices`, "voice boxes to choose from"). The tests update with them.
