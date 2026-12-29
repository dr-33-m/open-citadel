# 5. The 1.7.0 paywall: Maester first, more neurons second

**What the screen is for:** "Get Samwell for $6." Everything else, including the bigger plans, is one tap deeper.

**What exists today.** `PlanCarousel` swipes through three `PlanCard`s and **rests on Grand Maester** (`initialPlanId = "grand_maester"` in `plan-carousel.tsx`). Each card sells *brains to choose from* and *voice boxes*, and its height is a hand-summed 290pt. One gold CHOOSE button sits under the run. The paywall is entered from these places:

- `PlansSheet` (Samwell page via `PlansSheetHost`; reader voice failure; TTS settings; audiobook listen and walls; podcast transcripts)
- `PlanPicker` in the Settings cloud panel (signed out, and signed in with no plan)
- `SubscriptionManagementSheet` → `PlanChangeView` (upgrade and downgrade)

Onboarding sells nothing. The concierge is free.

Two gaps worth fixing in the same change:
- A chat turn refused with 402 says *"You are out of AI Credits"* (`services/cloud-chat.ts`). That is the old unit, and the message offers no way forward.
- `cloud-failure.ts` still has a `plan_required` case. That case disappears in 1.7.0.

---

## 1. Three designs

### A. "One plan, more neurons" (recommended)

The sheet sells Maester alone. A quiet row leads to a second view in the same sheet. That view is a list of three sizes, not a carousel.

```
MAIN                                    MORE NEURONS (same sheet, pushed)
┌────────────────────────────────────┐  ┌────────────────────────────────────┐
│ Samwell Cloud                      │  │ ‹ MAESTER                          │ gold back
│ {line from the wall that opened it}│  │ More neurons                       │ pinned
├────────────────────────────────────┤  │ Same brains, same voices. More of  │ header
│ ┌────────────────────────────────┐ │  │ him each month.                    │
│ │ [◈] Maester Samwell          ⓘ │ │  ├────────────────────────────────────┤
│ │ $6  a month                    │ │  │ ┌────────────────────────────────┐ │
│ │ ✓ 2,500 Neurons a month        │ │  │ │[◈] Maester     2,500      $6   │ │
│ │ ✓ He picks the best brain for  │ │  │ │    YOUR PLAN · 140 left        │ │
│ │   each message                 │ │  │ └────────────────────────────────┘ │
│ │ ✓ Every cloud voice            │ │  │ ┌────────────────────────────────┐ │ gold
│ │ ✓ Unused neurons roll over     │ │  │ │[◈] Grand Maester 10,000   $20  │ │ border
│ └────────────────────────────────┘ │  │ │    4× Maester                  │ │
│ 🔒 None of his brains keep what     │  │ └────────────────────────────────┘ │
│    you send.                       │  │ ┌────────────────────────────────┐ │
│ Talk to him a lot?  MORE NEURONS › │  │ │[◈] Archmaester  30,000    $50  │ │
│ ALREADY HAVE A PLAN?               │  │ │    12× Maester                 │ │
│  ↻ Restore purchases            ›  │  │ └────────────────────────────────┘ │
│  → Sign in                      ›  │  │ Harder questions use more neurons. │
│  ▣ Insider code                 ›  │  │ Plans differ only in how many.     │
├────────────────────────────────────┤  ├────────────────────────────────────┤
│ [ ◈ START FOR $6 A MONTH         ] │  │ [ ↗ UPGRADE TO GRAND MAESTER     ] │ pinned
│ Renews monthly. Cancel any time.   │  │ Renews monthly. Cancel any time.   │ footer
│   TERMS OF USE   PRIVACY POLICY    │  │   TERMS OF USE   PRIVACY POLICY    │
└────────────────────────────────────┘  └────────────────────────────────────┘
```

**Layout rules.** The header is a sibling above `Sheet.ScrollView`, which follows the house "headers never scroll" rule. The sheet takes a fixed `snapRatios`. The gold commit and the legal links go in the sheet `footer`, so the price, the renewal terms and the links are always on screen (App Review 3.1.2(c), Play's disclosure rule). Neuron figures use the serif in tabular numbers. The size rows are `Card`s with a hairline border, and the selected row takes `border-primary`. The row height stays fixed for every option, so nothing jumps.

**Copy by state:**

| Reader | Opens on | Copy and behaviour |
|---|---|---|
| First-time buyer | Main | The line comes from the wall that opened the sheet ("Samwell Cloud needs a plan to answer."). START FOR {store price} A MONTH. MORE NEURONS shows all three rows and selects Maester; the button reads CHOOSE {PLAN}. |
| Maester, low or out | **More neurons**, with Grand Maester selected | The Maester row says YOUR PLAN · {n} left · renews {date}. The line under the title reads "You have used most of this month's neurons. A bigger plan adds more today." (only if the server really grants at once on PRODUCT_CHANGE, so check this). If they do not upgrade, the way out is NOT NOW. Nothing is lost. |
| Grand Maester | More neurons, Archmaester row only | The Grand Maester row is marked YOUR PLAN. The manage sheet keeps "Downgrade plan" as a row. |
| Insider grant | Main, title "Maester is yours until {date}" | No gold START. MORE NEURONS stays. Above the button: "A plan you buy takes the place of your insider plan" (existing wording in `plan-manage-view.tsx`). |
| Slow offering | Main, drawn at once | Neurons and promises are now constants (no server counts), so the card arrives whole. Only the price shimmers, and the button stays disabled until it lands. |
| Failed offering | Main | The card stays. The price area gives way to `PlanOfferFailed` ("The plans could not be loaded. Check your connection and try again.", TRY AGAIN). The gold button stays disabled. Restore and Sign in still work. |

### B. "One card, a size switch"

The Maester card carries a three-stop segmented control under the price: `[2,500] [10,000] [30,000]`. Changing the stop rewrites the name, price and multiple in place, much like Apple's iCloud+ storage sizes. There is no second step. **Upside:** a single surface, and the most honest version of "more of the same". **Downside:** all three prices are visible on first look, which works against "just $6", and the owner asked for a link, not a switch. The other states behave as in A, but on the switch: a Maester holder opens with 10,000 chosen.

### C. "Staged offer"

This follows the `OnboardingStage` pattern: a gold `StageGlyph` (Brain), the headline **"Every brain, for $6"**, one line, and a `StatGrid` of three figures (**2,500** neurons · **every** brain · **every** voice). The gold button and a quiet MORE NEURONS link are pinned below it, and the link opens a sheet with A's rows. It is the most striking of the three, but it is too tall for the nested sheets (the reader's voice sheet). It suits the Samwell page's `needsPlan` wall. A first-run version of C can be built later from A's pieces.

**Recommendation: A.** It matches the owner's words (Maester alone, a small link). It works in every entry point, nested sheets included. It removes the carousel, which drops the 290pt hand-measured height, the gesture, three animated slides and the skeleton. It also reuses `ManagementRow`, `Card`, `GoldButton` and the `SubscriptionManagementSheet` back-row pattern.

---

## 2. Positioning the router

These are the lines that could sell it. All are honest: the router picks from a curated set, and the set is restricted to zero-data-retention endpoints.

1. **"He picks the best brain for each message."** Recommended for the card, because it is short and true.
2. "Quick questions get a quick brain. Hard ones get the strongest."
3. "The world's best brains, and Samwell chooses which one to think with."
4. "A hand-picked council of the world's best brains. He swaps between them as the work needs."

The trust line goes under the card, with a muted `Lock`: **"None of his brains keep what you send."** This line only holds if the request filters on ZDR. OpenRouter's Auto Router narrows its pool by ZDR settings and by an `allowed_models` hard list (`plugins: [{ id: "auto-router", allowed_models: [...] }]`). Ship both, or drop the line.

The info sheet (ⓘ) can carry the longer form: "Samwell has the world's best brains at his disposal. For each message he picks the one that fits: a fast one for a quick question, the strongest for a hard one." Avoid "all the brains in the world". It is not literally true, and App Review 5.6 / 3.1.2(a) treat promises that are not delivered as misleading.

**Name for the feature (optional).** "His Council" or "The Conclave" (the Citadel's council of archmaesters) fits the maester world. Keep it to the info sheet. Plain words sell better on the card.

**Thought panel label.** The OpenRouter response's `model` field reports the brain that answered. Map it through the catalogue `label`.
- Reasoning turn: **"Thought for 8 seconds with Claude Sonnet 5.5"**
- No reasoning: **"Answered with Claude Haiku 5.5"**
- Expanded panel, first line: **"Samwell chose Claude Sonnet 5.5 for this. 14 neurons."**

Pass this through `Reasoning.Trigger`'s `label` prop in `turn-status.tsx`. Do not edit the vendored `reasoning.tsx`.

---

## 3. Upgrade psychology, done ethically

- **Lead with a small, real commitment.** Foot-in-the-door: agreeing to a small request makes people more likely to agree to a larger one later (Freedman & Fraser, 1966). The $6 is the whole offer, and the bigger plans are only "more of it".
- **Anchor on Maester, not on a fake price.** People adjust from the first number they see (Tversky & Kahneman, 1974). The honest anchor is Maester itself: **"4× Maester"** and **"12× Maester"** are true multiples of `monthlyCredits`. No struck-through prices and no "worth $X".
- **No decoy.** Asymmetric dominance works by adding an option nobody should pick (Huber, Payne & Puto, 1982; Ariely's *Economist* example in *Predictably Irrational*, 2008). Today's carousel resting on the middle plan leans that way. In the new ladder each step is genuinely better per neuron: 417, 500 and 600 neurons per dollar. Say so plainly in the rows, and invent nothing.
- **One option on first look.** Choice-overload findings (Iyengar & Lepper, 2000) are real but small on average (Scheibehenne, Greifeneder & Todd, 2010). The real reason to show one plan is clarity, not a trick.
- **Offer the upgrade when the reader needs it.** Show it at the meter, at about 10% left (the existing `LOW_SHARE`), and at an out-of-neurons refusal. At either point the reader has just seen what they used the neurons on. Give it one quiet action (MORE NEURONS) under the meter, and no push notification. Show it once per period at most, dismissed with NOT NOW.
- **Avoid:**
  - confirmshaming ("No thanks, I like slow answers")
  - countdowns and false scarcity (DESIGN.md: "no manufactured urgency")
  - preselecting a dearer plan for a first-time buyer
  - hiding the renewal terms
  - a dismiss control hard to find (Play: an optional subscription must be "easy to dismiss")
  - blocking free on-device Samwell behind the wall

  The FTC's *Bringing Dark Patterns to Light* (2022) names most of these. Apple 3.1.2(a) removes apps that "trick users into purchasing a subscription under false pretenses", and 3.1.2(b) wants seamless upgrades with no accidental double subscriptions.
- **If a top-up pack is ever sold** (a consumable "more neurons"), Apple 3.1.1 says IAP credits "may not expire". The rollover cap could not apply to those neurons.

---

## 4. Economics

Under `creditValueUsd`, a neuron is $0.0008 on every plan ($2 / 2,500 = $8 / 10,000 = $24 / 30,000).

A p75 turn (`FORECAST_WORKLOAD`) priced against the current catalogue:
- Haiku 5.5: **1** neuron
- GPT‑6.1 Sol: **13**
- Sonnet 5.5: **14**
- Kimi K3: **21**
- Opus 5.5: **26**

What Maester's 2,500 neurons buy under different routing mixes:

| Routing mix | Avg neurons | Messages a month |
|---|---|---|
| 90% cheap / 10% Sonnet | 2.3 | ~1,090 (~36 a day) |
| 70% / 30% Sonnet | 4.9 | ~510 (~17 a day) |
| 50% / 50% Opus | 13.5 | ~185 (~6 a day) |

Today Maester is flash-only, at about 2,500 messages. Routing therefore makes each message better and the month shorter for anyone who asks hard questions. That is the honest upgrade pull the owner wants, and it needs no help.

**Margins.** Store fees are 15% (Small Business Program and Play subscriptions), so the net is $5.10 / $17 / $42.50 against AI budgets of $2 / $8 / $24. With rollover, the worst month spends 1.5× the grant: $3 / $12 / $36. Archmaester's worst case leaves $6.50, which is thin but positive. The grants and prices still hold.

**Honesty risks:**
1. **Never route up to burn neurons.** Use the same `allowed_models`, cost tier and policy on every plan. If Maester were routed dearer (or Archmaester cheaper), "plans differ only in neurons" would be false, and 5.6 calls that charging for what was not delivered. The charge stays the real token cost (`modelCostUsd`), and the panel shows it.
2. **Voices.** Every voice on every plan sounds generous. At 15 characters a second, Maester's 2,500 neurons last about 60 h of Kokoro, ~3.7 h of Gemini Flash Lite, ~2.4 h of Gemini Flash, ~1.9 h of Eleven v4 Turbo and **~55 min of Eleven v4**. The voice picker must show hours on the reader's own plan before the reader picks. Otherwise "every voice" reads as bait.
3. **The 1-neuron floor** (`costToCredits` rounds up) charges a cheap routed turn at about 1.4× its cost. That is fine, and the panel should still show it.

**Metrics to watch after launch:**
- **Neurons per message by routed model, and the share of turns routed to frontier brains.** If the frontier share drifts up without the questions getting harder, the router (or its tier) is burning neurons.
- Maester→upgrade conversion within 30 days of the first "low" meter.
- The share of Maester readers who hit zero before renewal (too many means churn, not upgrades).
- Refund and cancel rates in the first week.

---

## 5. Files that would change

- `packages/samwell-shared/src/billing.ts`: drop `planIncludes` gating, the band multipliers and `mostExpensiveModelId` (no picker). Update the comments.
- `packages/samwell-shared/src/models.ts`, `voices.ts`: remove `minPlan` as a gate; make the router's allowed list the catalogue.
- `features/billing/components/plan-card.tsx`: becomes the Maester hero card (neurons, router line, voices, rollover). Drop `modelCount` and `voiceBoxCount`.
- `plan-carousel.tsx`, `plan-run.tsx`, `plan-slide.tsx`, `plan-carousel-skeleton.tsx`: delete. Replace with `plan-offer.tsx` (card, trust line, MORE NEURONS row, ways in) and `plan-sizes.tsx` plus `plan-size-row.tsx` (the rows).
- `plans-sheet.tsx`: pinned header, two views (offer and more) with a back row, footer commit and legal. New `initialView` prop.
- `plan-picker.tsx`: the Settings panel renders `PlanOffer`.
- `plan-change-view.tsx`, `subscription-management-sheet.tsx`: upgrade and downgrade use `PlanSizes`. UPGRADE PLAN becomes MORE NEURONS.
- `plan-manage-view.tsx`: copy ("More neurons"; "You are on the largest plan.").
- `plan-info-sheet.tsx`, `plan-neurons.tsx`, `plan-spend-*.tsx`, `hooks/use-plan-info.ts`, `utils/plan-spend.ts`, `utils/plan-facts.ts`: no per-plan brain lists. Show how far a month goes, as messages (with a range) and voice hours.
- `credit-meter.tsx`: an optional `onMore` action when low.
- `hooks/use-plan-offer.ts`: `ready` no longer waits on the plan preview.
- New `utils/plan-offer-copy.ts` (+ test): title, line, button and selected row per reader state (the table in §1).
- `utils/plan-standing.ts`, `utils/insider.ts`: copy.
- `features/settings/components/cloud-panel.tsx`: subtitles. The brain CHANGE row goes.
- `features/tts/utils/cloud-failure.ts`: drop `plan_required`; out of neurons offers MORE NEURONS.
- `features/tts/utils/cloud-voices.ts` (`plansForMaker`), `hooks/use-voice-source.ts`, `use-cloud-voice-pane.ts`, `utils/cloud-voice-cards.ts`: no locked voice boxes. Show hours per voice.
- `features/reader/hooks/use-cloud-voice-failure.ts`: copy. No voice move after an upgrade.
- `features/samwell/components/samwell-sheets.tsx`, `features/chat/hooks/use-samwell-status.ts`: wall lines.
- `services/cloud-chat.ts`: the 402 copy says Neurons and offers more.
- `features/chat/components/turn-status.tsx` (+ the chat store's turn metadata): the "with {brain}" label.
- `features/onboarding/components/concierge-sign-in-sheet.tsx`: "Grand Maester Samwell runs in the cloud" names a plan. Reword.
- `release-notes.json`, `BILLING-PLAN.md` (the decisions table).

---

**Sources.** [Apple App Review Guidelines 3.1.1, 3.1.2, 5.6](https://developer.apple.com/app-store/review/guidelines/) · [Google Play subscriptions policy](https://support.google.com/googleplay/android-developer/answer/9900533) · [OpenRouter Auto Router](https://openrouter.ai/docs/guides/routing/routers/auto-router) · [FTC, Bringing Dark Patterns to Light (2022)](https://www.ftc.gov/reports/bringing-dark-patterns-light) · Freedman & Fraser (1966), *JPSP* 4(2) · Tversky & Kahneman (1974), *Science* 185 · Huber, Payne & Puto (1982), *J. Consumer Research* 9(1) · Ariely, *Predictably Irrational* (2008) · Iyengar & Lepper (2000), *JPSP* 79(6) · Scheibehenne, Greifeneder & Todd (2010), *J. Consumer Research* 37(3).
