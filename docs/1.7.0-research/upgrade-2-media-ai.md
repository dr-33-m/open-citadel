# 1.7.0 upgrade research: media, reading and AI native libraries

Checked live on 2026-12-10 (npm registry, GitHub, changelogs). Expo SDK 58 is `expo@58.1.2` (npm `latest`). Its `bundledNativeModules.json` pins **react-native 0.88.2**, react 19.3.0, react-native-worklets 0.13.0, expo-audio ~58.0.12, expo-crypto ~58.0.9, expo-secure-store ~58.0.4 and expo-web-browser ~58.1.0.

## Recommendation

1. **Fold the Readium patch into the fork, but don't rebase it yet.** `@dr33m/react-native-readium` is the owner's fork (maintainer dr33m, repo `dr-33-m/react-native-readium`, branch `open-citadel-main`), cut from upstream **5.0.0-rc.17**. Commit the patch's ~2,300 hand-written lines to that branch, regenerate nitrogen with the nitrogen version that matches the Nitro runtime picked for SDK 58, and publish `5.0.0-rc.35`. The patch then goes away. Upstream has no TTS ([issue #24](https://github.com/5-stones/react-native-readium/issues/24) is still open), so the fork can't be dropped. Rebasing onto upstream 5.3.0 is a separate project for 1.8.
2. **Drop the `@openrouter/sdk` patch.** `@tanstack/ai-openrouter` 1.2.0 still pins `@openrouter/sdk` to exactly `0.13.20`, but it no longer uses the SDK's zod schemas. It sends requests through its own fetch client and generated remap tables (`dist/esm/client/{chat,http,remap}.js`), and imports only error classes from the SDK. The patch would still apply, but nothing reaches the code it changes. Those tables repeat two of the same bugs (see risks), so expect a small patch on `@tanstack/ai-openrouter` in its place.
3. **Move react-native-executorch to 0.10.7, not 1.0.0, for 1.7.0.** 0.10.6 is the release that adds RN 0.87/0.88 and Expo SDK 58 support. 0.10.7 keeps the same model URLs (`…-gemma-4/resolve/v0.10.0`) and the same runner API. 1.0.0 is three days old, rewrites the `@experimental` runner the app depends on, and changes every model URL, so users would download Gemma again. For image attachments, 0.10.7 already ships LFM 2.5 VL 450M and 1.6B. Gemma 4 E2B with vision (`GEMMA4_OMNI_E2B`) only exists in 1.0.0.
4. **Rebase `@rntp/player` onto 5.13.0 and shrink its patch.** 5.11 took in three of the patch's nine fixes.
5. **Bump the rest with little risk:** react-native-purchases to **11.1.1** (not 12), react-native-blob-util to **1.2.0**, react-native-enriched-markdown to **1.2.0**, `@logto/rn` to 1.3.0 plus a peer-rule widening.

## Risks

- **RevenueCat 12 drops CocoaPods** and needs Swift Package Manager (SPM). RevenueCat's guide says SPM on Expo SDK 58 is only a preview and tells Expo apps that still use CocoaPods to stay on 11. Readium installs through CocoaPods (`readium_pods.rb`), so the app stays on CocoaPods. 11.1.1 needs `PurchasesHybridCommon` 20.16.0, which is on the CocoaPods CDN. Trunk has been read-only since 2026-12-02, so no newer pods will appear.
- **Non-streamed OpenRouter calls may fail.** `@tanstack/ai-openrouter` 1.2.0 checks non-streamed responses against tables generated from SDK 0.13.20. In those tables `system_fingerprint` is required, and so are `upstream_inference_prompt_cost` and `upstream_inference_completions_cost` whenever `cost_details` is present. These are the bugs our SDK patch fixed. Streamed responses are not checked. `server/src/structured-analysis.ts` (`outputSchema`) is the call at risk.
- **Auto Router fields are dropped.** The same tables throw away unknown keys, so `plugins[{id:'auto-router', cost_tier, excluded_models}]` reaches OpenRouter without them. `provider.max_price` does pass through.
  - SDK 1.5.205 (latest) does model `costTier`, `excludedModels` and `pinModel` in `autorouterplugin.js`.
  - The adapter only gets them once TanStack moves to SDK 1.x ([TanStack/ai#1610](https://github.com/TanStack/ai/issues/1610), still open).
  - Until then the fix is either a three-line patch to `client/tables/chat.js` or a `wrapFetch`/`httpClient` that rewrites the request body.
  - Even SDK 1.5.205 has not fixed `system_fingerprint`, `cost_details` or the `instanceof Request` checks. Re-check all three when #1610 lands.
- **The Readium fork's generated code must match the Nitro runtime.** The patch carries 268 regenerated nitrogen files (~21,800 lines). If SDK 58 moves Nitro to 0.37.x (0.37.2 was built against RN 0.88.0, per [margelo/nitro#1746](https://github.com/margelo/nitro/pull/1746)), regenerate inside the fork. Don't carry the generated output in a patch.
- **The fork is far behind upstream on native Readium:** Swift 3.5 and Kotlin 3.1.2, against upstream 5.3.0's 3.11 and 3.3.0.
- **Two libraries now link Media3.** The fork pins `androidx.media3:media3-common:1.9.0`, and `@rntp/player` 5.10+ brings Media3 1.11.0. Gradle resolves to the higher version, which works, but test TTS read-aloud.

## Table

| Package | Now | Target | Breaking changes that touch us | Patch verdict |
|---|---|---|---|---|
| `@dr33m/react-native-readium` | 5.0.0-rc.34 | 5.0.0-rc.35 (own fork) | None from upstream, since we stay on the rc.17 base. Regenerate nitrogen to match the Nitro version | **Fold into the fork.** Upstream has no TTS ([#24](https://github.com/5-stones/react-native-readium/issues/24)) |
| `@rntp/player` | 5.6.0 | 5.13.0 | 5.10 requires bridgeless (fine on 0.88). 5.12 adds a `reason` field on `MediaItemTransition` (used in 3 files). 5.11 deprecates `handling`, `perCommandHandling` and `Event.Remote*`, which we use; they are removed only in 6.0. 5.9.2 replaces `registerBackgroundEventHandler` (we use it; it is kept for compatibility). 5.8 stops `skipToIndex` from starting playback on iOS when paused (we use it in audiobook `queue.ts` and `events.ts`) | **Rewrite, smaller.** Drop the three hunks 5.11 took in ([rntp.dev/changelog](https://rntp.dev/changelog)) |
| `react-native-executorch` | 0.10.4 | **0.10.7** (1.0.0 later) | 0.10.6 needs blob-util ≥0.24.11 and drops the Android DownloadManager fetcher (#1487). For 1.0.0: runner API rewrite (#1508), new model URLs, `QWEN3_0_6B` loses `MLX_INT4` (the catalogue uses it), `XNNPACK_FP32` removed | **Rewrite, smaller.** Keep the phonemizer and iOS progress hunks, drop the Android DownloadManager hunk |
| `react-native-enriched-markdown` | 1.0.2 | 1.2.0 | Android math is now opt-in through `LatexMathPlugin` only (#980). We have `enableMath: false`, and the `package.json` block is still read | No patch |
| `react-native-blob-util` | 0.24.11 | 1.2.0 | 1.0 is a native rewrite: New Architecture only, RN ≥0.84, iOS 15.1. Our calls (`fs.dirs`, `exists`, `readFile`, `unlink`) are unchanged. ExecuTorch [#1617](https://github.com/software-mansion/react-native-executorch/issues/1617) reports that 0.2x fails on Xcode 27 and that 1.0.0 passes with RNE | No patch |
| `react-native-purchases` | 10.9.0 | **11.1.1** | 11: Play Billing 9.1, Kotlin 2.1, `periodType` typing, `syncAmazonPurchase` (none of these are used). 12 drops CocoaPods and needs RN 0.88 | No patch |
| `@logto/rn` | 1.2.0 | 1.3.0 | Peer change only. Its peers cap expo-crypto, expo-secure-store and expo-web-browser at `<58`, so `peerDependencyRules.allowedVersions` must say `58` | No patch |
| `@openrouter/sdk` | 0.13.20 (patched) | 0.13.20, pinned by ai-openrouter 1.2.0 | None. The adapter no longer calls the patched code | **Drop.** Add a patch on `@tanstack/ai-openrouter` only if the structured-output test fails or Auto Router fields are needed |

## What each patch does

### `@dr33m__react-native-readium.patch` (1.18 MB, 298 files)

About 92% of it (268 files) is regenerated nitrogen output: `nitrogen/generated/{android,ios,shared}` and `lib/nitrogen`. The hand-written part:

- **JS and spec** (`src/specs/ReadiumView.nitro.ts`, `ReadiumView.tsx`, `types`, `web`):
  - `onNavigatedByUser`, so a page turned by the reader can be told apart from one turned by the app.
  - Bring-your-own TTS voice: `onTTSSynthesisRequest`/`Cancel`, `ttsProvideAudioChunk` (PCM), `ttsProvideEncodedAudio` (`audio/mpeg`, decoded natively) with `ttsCanDecodeAudio`, and `ttsSynthesisFailed`.
  - `onTTSUpcoming`, a look-ahead of the next utterances so cloud or Kokoro audio can be fetched early.
  - `evaluateJavaScript`.
- **Android:**
  - A Kokoro `TtsEngine` and its provider, preferences and settings.
  - A streaming MP3 decoder (`Mp3Frames`, `Mp3StreamDecoder`) and `UpcomingUtterances`.
  - `TTSManager` turns the page natively on each utterance.
  - User-versus-app move tracking in `BaseReaderFragment`, with the opening-locator echo suppressed.
  - `build.gradle` follows `reactNativeArchitectures` (fixes x86_64 emulator links) and adds `media3-common`.
- **iOS:**
  - The same engine, decoder and look-ahead (`KokoroTTSEngine`, `Mp3StreamDecoder`, `UpcomingUtterances`, `TTSManager`).
  - A non-consuming `UserInputObserver` in `ReaderViewController` that drives `userMovePublisher`.

Upstream overlap: "respect React Native architecture filters" (5.3.0) and Android edge-tap page turns (5.3.0). Both matter only for a future rebase.

### `@rntp__player.patch` (≈1,000 lines), against 5.6.0

1. `setupPlayer` no longer resets the capabilities (**upstream in 5.11**).
2. Skip buttons through media-button preferences (**upstream in 5.11**, as `MediaButtonPreferences.kt`).
3. Runtime skip intervals for the lock screen and headset (**upstream in 5.11**).
4. `startPosition` on queue load, so the first item doesn't snap back to 0 (not upstream).
5. Constant-bitrate seeking for MP3/AAC files with no seek table, so the podcast scrubber works (not upstream).
6. A notification tap opens a VIEW deep link. Upstream still uses the bare launch intent.
7. A custom Highlight button and `RemoteHighlight` event (ours).
8. `ChapterClock`: the lock screen shows the chapter's time while a sentence plays (ours).
9. iOS keeps reporting "playing" across item-to-item continuations, so play doesn't flicker for every sentence (not upstream; 5.8 fixed only the lock-screen artwork and duration).

File 4, 5 and 9 upstream as issues or PRs. Items 6 to 8 are features only this app needs.

### `react-native-executorch.patch`

- **Kokoro phonemizer is never disposed.** `Module::~Module` segfaults on some Android phones (seen in Play Console). This is still unfixed in 1.0.0 (`scope.track(phonemizer)` at `kokoroTextToSpeech.ts:306`), and no upstream issue exists. **File one.**
- **Download progress uses `{interval: 250}` instead of `{count: 100}`.** The Android half goes away with 0.10.6 (#1487 removed DownloadManager). The iOS half is still `count: 100` in both 0.10.7 and 1.0.0.

### `@openrouter__sdk@0.13.20.patch`

- Logs the zod issue paths and the error body in `matchers.js`.
- Makes `system_fingerprint` and the split `cost_details` fields optional.
- Replaces `instanceof Request/Response` with `z.any()` in all 15 error schemas.
- Adds a `z.any()` fallback to the chat response union.

None of it runs under ai-openrouter 1.2.0, as explained above.

## `.fingerprintignore` (ExecuTorch postinstall)

Upstream has fixed three of the four causes:

- iOS artifacts now download on every host (0.10.5, #1512).
- AppleDouble files are removed (0.10.5, #1514).
- Binaries for backends that are no longer enabled are removed (1.0.0 `download-libs.js`; check 0.10.7 before relying on it).

pnpm still doesn't rerun a postinstall when the `package.json` block changes, so keep the `rne-build-config.json` ignore and the `fingerprint.config.js` hashing. After the bump, the `._*` line can go. Keep the `third-party/**` lines unless `scripts/fingerprint-diff.sh` shows the same fingerprint for a Linux install and a Mac install.

For enriched-markdown 1.2.0, the postinstall only downloads tree-sitter and RaTeX. Both are opted out here, and pnpm does not run that postinstall anyway (it isn't in `onlyBuiltDependencies`).

## Upgrade order (each step is one commit and one device build)

1. **Server (JS only).** Move to `@tanstack/ai` 1.13 and `ai-openrouter` 1.2, and drop the `@openrouter/sdk` patch.
   - Test: a streamed Samwell Cloud chat, a structured analysis (non-streamed), web search, and the onboarding call.
   - Check usage and cost in the logs. If the auto-router fields are needed, add the `ai-openrouter` table patch and confirm the request body shows `cost_tier` and `excluded_models`.
2. **Readium fork rc.35** (still on SDK 57).
   - Diff `node_modules` before and after: it should match the patched output exactly.
   - Test: open an EPUB, turn pages by swipe, edge tap and TOC jump. Read aloud with the phone voice, Kokoro and a cloud voice, with highlighting and auto page turns.
3. **SDK 58 core** (the other agent's work), with the Readium nitrogen regenerated for the chosen Nitro version and the Logto peer rule set to `58`.
   - Test: a cold start, sign in and out with Logto, then everything from step 2 again.
4. **react-native-blob-util 1.2.0 and react-native-executorch 0.10.7**, with the patch remade (two hunks).
   - Test: download a model from scratch with progress (iOS and Android), run on-device Samwell with Gemma 4 E2B including a tool call, and use Kokoro read-aloud several times (the phonemizer reuse).
   - Run `scripts/fingerprint-diff.sh` for both platforms.
5. **@rntp/player 5.13.0** with the patch rewritten.
   - Test audiobooks: lock-screen play, pause, skip and scrub, the chapter clock, the Highlight button, sentence continuity on iOS, and resume position.
   - Test podcasts: scrubbing an episode with no seek table, and a notification tap opening the right screen.
   - Test with a headset.
6. **react-native-purchases 11.1.1.** Test a purchase and a restore in the RevenueCat Test Store on Android and iOS, with no Play Billing errors.
7. **react-native-enriched-markdown 1.2.0.** Test chat markdown: lists, code, blockquotes and links while text streams in.
8. **Later, after 1.7.0:**
   - react-native-executorch 1.0.x, for Gemma 4 Omni vision, the runner rewrite and new model downloads.
   - Rebasing the Readium fork onto upstream 5.3.x.
   - RevenueCat 12, once the app moves to SPM.

Sources: npm registry; [rntp.dev/changelog](https://rntp.dev/changelog); [ExecuTorch releases v0.10.5–v1.0.0](https://github.com/software-mansion/react-native-executorch/releases); [RevenueCat 11.0.0](https://github.com/revenuecat/react-native-purchases/releases/tag/11.0.0) and [12.0.0](https://github.com/revenuecat/react-native-purchases/releases/tag/12.0.0) release notes; [RevenueCat SPM migration guide](https://www.revenuecat.com/docs/sdk-guides/react-native-cocoapods-to-spm-migration); [blob-util Migration.md](https://github.com/RonRadtke/react-native-blob-util/blob/master/Migration.md); [enriched-markdown v1.2.0](https://github.com/software-mansion/enriched-markdown/releases/tag/v1.2.0); [logto-io/react-native v1.3.0](https://github.com/logto-io/react-native/releases/tag/v1.3.0); [TanStack/ai#1610](https://github.com/TanStack/ai/issues/1610).
