# W2: Maester-first paywall, and every voice on every plan

Branch `dr-33-m/w2-paywall-voices`. Not pushed, nothing deployed, nothing run against production.

## Commits (merge all three together; the first two are split for reading and do not type-check alone)

- `24faba3` feat(voices): every cloud voice on every plan, in shared and on the server
- `7839010` feat(voices): no locked voice boxes, and each voice says how long it lasts
- `3606fb3` feat(billing): the Maester-first paywall, and more neurons when they run out

## Files deleted

`src/features/billing/components/`: `plan-carousel.tsx`, `plan-run.tsx`, `plan-slide.tsx`, `plan-carousel-skeleton.tsx`

## Step 5: does an upgrade grant the new plan's neurons at once?

**iOS: yes. Android: no.** This is from reading the code and store behaviour, not from a real purchase.

- Android upgrades use `CHARGE_PRORATED_PRICE` (`src/services/purchases.ts`), so Play keeps the old renewal date.
- The server treats the same period end as the same period (`syncEntitlement` and `grantMonthly` in `server/src/billing.ts`). It changes the plan and grants nothing.
- So a Maester reader who is out of neurons and upgrades on Android pays the difference and gets **no neurons until renewal**.
- The App Store starts a new period on an upgrade, so the server grants at once.

Copy as shipped: iOS "A bigger plan adds more today." Android "A bigger plan adds more from {date}."

Grant logic is unchanged. **Owner decision:** if Android should add neurons today, either use a Play replacement mode that starts a new period (such as `CHARGE_FULL_PRICE`) or grant the difference on the server.

## Checks

- `tsc --noEmit`: only two errors, both on the untouched base (`color-swatch.tsx`, `ui/gold-button.tsx`).
- `vitest run`: 2065 pass, 1 fails. The failure also happens on the untouched base (`tts-route.test.ts`, "believes a cost of nothing for a piece the reader cut short").
- `eslint` on changed paths: clean. Server build: passes. No import cycles in the touched folders.
- New tests: `plan-offer-copy` (every reader state), `upgrade-offer`, voice ungating in shared and server (including the startup step that opens gated rows).

## Screenshots

None. No device was attached and no emulator was running, and this worktree has no `.env`, so a build from here could not draw the paywall. **None of the new UI has been seen on a screen.**

## For the merge: edits outside my list (all small, all forced)

- `server/src/index.ts`: the health check used the removed `voicesForPlan` (G2 is splitting this file).
- `server/src/voice-routes.ts`, `voice-metadata.ts`: admin no longer takes `minPlan` (the register script's field is now ignored).
- `src/services/cloud-tts/request.ts`: `plan_required` removed.
- `src/app/_layout.tsx`: mounts `UpgradeOfferHost` (G1 may touch this file).
- New `src/stores/upgrade-offer.ts`. New props on `choice-chips.tsx` and `text-switch.tsx` for the hours line. `listeningTime` in `utils/format.ts`.
- `cloud-panel.tsx`: besides subtitles, the paywall and manage-sheet props and the meter's MORE NEURONS. The brain row is untouched (W1).
- `cloud-chat.ts`: the 402 copy, the offer spread into that toast, one import.
- `stores/subscription.ts`: `catalogue` and `modelsByPlan` removed (the server still sends them; the app no longer reads them). Also fixed: buying over an insider plan asked Play to replace a subscription that does not exist, which it refuses.

## Things to know

- "None of his brains keep what you send." is only true once W1 sends `zdr: true` and the owner sets the OpenRouter account to ZDR only.
- The message ranges (Maester "170 to 1,000") are app constants of 2.5, 5 and 14 neurons a message, from the research forecast. Revisit once the router's real costs are logged.
- A 1.7.0 app against the old production server (App Review) shows every voice; picking one that server still gates says "That voice is not answering."
- The once-per-period limit is on the offer in the out-of-neurons toast. MORE NEURONS under the meter stays while the balance is low.
- Not edited, now stale: the `open-citadel-structure` skill's table (names `PlanCarousel`), `CLOUD-VOICES-HANDOVER.md` (expects `voicesByPlan` 1/3/5), `BILLING-PLAN.md`.

## Device checks for the owner

### Each reader state

1. **First-time buyer** (Samwell page SEE PLANS; Settings > Samwell > Cloud; Reading voice > Cloud): Maester alone, price shimmers then lands, START FOR $6 A MONTH, price terms and legal links on screen. MORE NEURONS shows three sizes with Maester chosen; the back row and Android back both return.
2. **Maester, low or out** (250 neurons or fewer): MORE NEURONS under the meter opens the sizes with Grand Maester chosen and NOT NOW. A chat turn at zero shows the toast with its upgrade icon; the next one in the same period is the plain message.
3. **Maester, not low:** sizes, with "The extra neurons start on {date}" on Android.
4. **Grand Maester:** own row plus Archmaester only. **Archmaester:** no buy button, CLOSE.
5. **Insider:** "Maester is yours until {date}", no START, MORE NEURONS still there. Buy a bigger plan over it on Android.
6. **Slow and failed offering** (airplane mode on a fresh install): the card stays, TRY AGAIN where the price was, button disabled, Restore and Sign in work.
7. **Sheets over sheets:** the paywall from the reader's voice failure; an insider code redeemed from inside the paywall (its done screen should stay until you close it).
8. **Small phone, large text** (A33): the pinned footer fits and the content above it still scrolls.

### RevenueCat test store

9. Buy Maester, then upgrade to Grand Maester, then downgrade from Manage plan. Check the balance after each. The test store may grant at once even on Android; real Play behaviour needs an internal test track.

### Voice picker hours (seed prices; live prices may differ a little)

10. Tabs and version chips should read:

| Plan | Kokoro | Google | ElevenLabs |
|---|---|---|---|
| Maester | 60 H | 2.4–3.7 H | 54 MIN–1.9 H |
| Grand Maester | 239 H | 9.8–15 H | 3.7–7.4 H |
| Archmaester | 717 H | 29–44 H | 11–22 H |

11. After the server is deployed, play an ElevenLabs voice on a Maester account.
