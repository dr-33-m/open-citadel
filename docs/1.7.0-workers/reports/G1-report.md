# G1 report: the engine upgrade

Branch `dr-33-m/g1-engine`. The app is on Expo SDK 58 (React Native 0.88.2,
React 19.3.0). G2 and W2 are merged in. Committed; nothing pushed, published or
deployed.

The merged app **builds for Android**. It has **not been run on any device**,
and there is **no iOS build**.

## Act on this first: the server's Docker build is broken until rc.35 is on npm

The app depends on `vendor/dr33m-react-native-readium-5.0.0-rc.35.tar.gz`, and
the `Dockerfile` does not copy `vendor/`, so its install step fails with
`ENOENT`. Reproduced by running that step on exactly the files the Dockerfile
copies (no Docker on this machine).

Either publish rc.35 and switch to it (below), or add one line after
`COPY patches ./patches`:

```dockerfile
COPY vendor ./vendor
```

With that line the same install step passes. The Dockerfile is not G1's, so it
is not changed here.

## Open decisions (the owner's)

### 1. Publish Readium `5.0.0-rc.35`

This publishes the exact tarball the Android build was made with:

```bash
pnpm publish /home/thamsanqa/orca/workspaces/open-citadel/react-native-readium/dr33m-react-native-readium-5.0.0-rc.35.tgz \
  --access public --tag next --no-git-checks
```

Then, in the app: set `"@dr33m/react-native-readium": "5.0.0-rc.35"`, delete
`vendor/`, run `pnpm install`.

The source is branch `open-citadel-rc35` in
`~/orca/workspaces/open-citadel/react-native-readium`, three commits over
`open-citadel-main`, **not pushed**. Push it before that folder is cleaned up.

### 2. Background model downloads

ExecuTorch 0.10.6 removed its Android DownloadManager backend. Now a model
download **stops when the app is suspended** and resumes the next time it is
asked for. Before, Android carried on in the background. Gemma is several GB, so
readers will notice. The research did not catch this.

The fix is ExecuTorch's optional library,
`@kesha-antonov/react-native-background-downloader` (5.1.1; ExecuTorch needs
4.4.0 or later). It uses it by itself, so no app code changes. What it takes:

- add the package and its Expo config plugin to `app.json`;
- the plugin edits the iOS `AppDelegate` and adds an MMKV Gradle dependency;
- Android gains a data-sync foreground service and its permissions
  (`FOREGROUND_SERVICE_DATA_SYNC`, `RUN_USER_INITIATED_JOBS`). **Google Play
  asks for a declaration** for that foreground service type;
- a new native build, and a device test of a download with the app backgrounded
  and killed, on both platforms. Its New Architecture and RN 0.88 support has
  not been built or tried here.

Recommendation: add it. Not added.

## Commits

| Commit | What |
|---|---|
| `8bae650` | pnpm 10.34.9 |
| `5d32c81` | Security bumps: drizzle-orm 0.45.4, drizzle-kit 0.31.11, zod 4.6.7, fast-xml-parser 5.12.1, vitest 4.1.12 |
| `f2db66a` | zustand, tailwind-merge, linkedom, jszip, hugeicons, lucide, manrope |
| `3ee5b92` | screen-transitions 4.2.0; one patch for both fixes; `vendor-fixes/` and the Metro redirect deleted |
| `1ed1063` | uniwind 1.14.1; patch cut down to `ScopedTheme` |
| `7998b40` | reorderable-list 0.18.3; patch re-keyed |
| `a95844a` | `use-player-controls` no longer dispatches a function; new tested util `without-route.ts` |
| `16a5871` | `@react-navigation/elements` removed |
| `dcd6bd2` | Readium rc.35 and Nitro 0.37.2; the 1.18 MB patch deleted |
| `32e2ad6` | **The SDK 58 bump**: Gesture Handler 3.3, Reanimated 4.7.2, worklets 0.13.2, screens 4.31, pager-view 9, Logto 1.3; Gradle 8.13 pin removed; `File.writeSync`; `RNHostView` style; types opt-out |
| `6a6e08a` | Fingerprint on the `balanced` preset; `.fingerprintignore` deleted |
| `7bd19e8` | ExecuTorch 0.10.7, blob-util 1.2.0; patch remade |
| `7ee8665` | `@rntp/player` 5.13.0; patch rewritten |
| `eaac475` | react-native-purchases 11.1.1 |
| `872b817` | enriched-markdown 1.2.0 |
| `d4c0d98` | expo-asset, a required peer of SDK 58's expo-audio |
| `2da610b`, `bff5812` | Reanimated record; two comments naming old patch files |
| `06d1e41` | `compileSdkVersion` 37 (SDK 58's libraries require it; `targetSdk` stays 36) |
| `2c1c7b2` | Readium repacked: one annotation stopped compiling |
| `7e1b4b8` | Merge of the integration branch (G2, W2). Only `package.json` and the lockfile conflicted |
| `2272fe1` | The player patch covers `lib/` too, which eslint reads |
| `4a5d154` | `TODO-ANDROID.md` §1 closed |
| `31544c7` | react-query and its persist packages 5.108.7 |

## Patches

| Patch | Final state |
|---|---|
| `expo-modules-core` | Dropped: fixed upstream |
| `@openrouter/sdk` | Dropped by G2 |
| `@dr33m/react-native-readium` | Deleted: folded into the fork as rc.35 |
| `react-native-screen-transitions@4.2.0` | Rewritten: the `getSync` read, plus the missing-scene guard that was in `vendor-fixes/` |
| `uniwind@1.14.1` | Rewritten: `ScopedTheme` only; the `useCSSVariable` half is upstream |
| `@rntp/player@5.13.0` | Rewritten against a heavily reworked service. Kept: start position, constant-bitrate seeking, notification deep link, Highlight button, chapter clock, iOS continuation. Dropped: the three fixes upstream took in 5.11 |
| `react-native-executorch@0.10.7` | Rewritten: phonemizer never disposed; progress by time (now covers both platforms) |
| `react-native-svg` | Kept, unchanged |
| `@gorhom/bottom-sheet` | Kept, unchanged |
| `react-native-reorderable-list@0.18.3` | Re-keyed, unchanged |

## Where this differs from the plan or the research

- **React Native's Strict TypeScript API is switched off** (`tsconfig.json`,
  `react-native-legacy-deep-imports`). It raised 137 errors, most in vendored
  PanelUI, and fixing them meant editing some fifty vendored files while W2 was
  in them. Types only, no run-time effect. It is a deprecated escape hatch, so
  it will need doing once PanelUI moves.
- The six `File.write()` calls became `writeSync()`, which is what they assumed.
- The Readium fork needed three fixes beyond the patch: an `@Serializable` that
  no longer compiled, two type errors in the folded sources, and the new Nitro
  JNI entry point. Its `yarn.lock` is not updated: its example apps still ask
  for the pre-fork package name, so yarn cannot install there.
- Expo suggested adding config plugins (`expo-font`, `expo-secure-store` and
  others). Not added: the app does not need them, and the secure-store one would
  add a Face ID permission string.
- Edited outside the listed files: `tsconfig.json`, new `vendor/`, and one line
  in `src/features/tts/hooks/use-voice-preview.ts` (`writeSync`).

## Checks

On the merged branch.

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile` | Passes, also from a fresh clone, with no patch warnings |
| `pnpm exec tsc --noEmit` | 2 errors, both there before (`transitionProperty` in `color-swatch.tsx` and `gold-button.tsx`) |
| `pnpm exec vitest run` | 2095 of 2096. The failure was there before: `tts-route.test.ts`, "believes a cost of nothing for a piece the reader cut short" |
| `pnpm exec eslint src` | 103 errors, 27 warnings: the same, file for file, as before |
| `pnpm server:build` | Passes |
| `pnpm exec expo install --check` | Up to date |
| `pnpm dlx expo-doctor@latest` | 19 of 20. The one left says `app.config.js` ignores `app.json`; it does read it, with `require` |
| `eas build --local --platform android --profile development` | **Succeeds** |
| `pnpm exec expo export` | Android passes on the final commit; iOS passed before the merge |

The APK is `~/.cache/oc-g1-dev.apk`. It was built before the react-query commit,
which is JavaScript only, and a dev client takes its JavaScript from Metro.

### Fingerprint

- The runtime version EAS worked out in its own fresh install matched the
  checkout's Android fingerprint (`75545200…`).
- The iOS fingerprint of that build directory, after Gradle had run in it,
  matched the checkout's (`4070b10c…`).
- It did not move after rewriting a library manifest and ExecuTorch's
  postinstall output by hand.

So `TODO-ANDROID.md` §1 is marked closed.

## Not verified

- **Nothing was launched**, on a phone or an emulator. Compiling is all that is
  shown.
- **No iOS compile.** The riskiest untested code is Swift: the player's
  continuation fix and chapter clock were ported onto reworked upstream files,
  and Readium's Swift has not met Nitro 0.37.
- **No release build**, so R8 under AGP 9 is untried.

## Device test list

Galaxy A33 and an iPhone.

**Start and account**
- [ ] Cold start.
- [ ] Sign in and out with Logto.
- [ ] Buy and restore in the RevenueCat Test Store, both platforms, with no Play Billing errors.

**Screens and gestures** (Gesture Handler 3, Reanimated 4.7, new screens)
- [ ] Push and pop deep stacks, quickly, also while books sync. No crash to the error screen, no native abort.
- [ ] Sheets dragged open and shut.
- [ ] Layout animations look right. If not, set `USE_LEGACY_LAYOUT_ANIMATIONS_PROXY`.
- [ ] Swipe between the hub's pages (pager-view is rebuilt on Compose).
- [ ] The scrubber, pull to sync, swipe to dismiss, highlight notes.
- [ ] Reorder Up Next.
- [ ] Switch theme, from Settings and with the hub open.
- [ ] The chat keyboard.
- [ ] Export a quote as an image.
- [ ] Android: a floating button menu with icons.

**Reader**
- [ ] Open a book; turn pages by swipe, edge tap and contents jump.
- [ ] Read aloud with the phone voice, Kokoro and a cloud voice: highlighting and automatic page turns.
- [ ] Enter and leave a book during transitions.

**Audiobooks and podcasts**
- [ ] Lock screen play, pause, skip and scrub; the chapter's clock.
- [ ] Android: the Highlight button, and that it fills.
- [ ] iOS: sentences run on without the play button blinking.
- [ ] Jump to another sentence while paused (iOS now stays paused, as Android does).
- [ ] An episode resumes where it was left, not at the start.
- [ ] Scrub an episode that had no scrubber before the patch.
- [ ] Tap the notification: the right screen opens.
- [ ] Change the skip lengths; the lock screen follows.
- [ ] Headset buttons.
- [ ] Stop a book from the reader, then go back: no empty player.

**On-device Samwell**
- [ ] A model already downloaded is still there after the update.
- [ ] Download a model from scratch, with progress. Background the app part way, return, and see it resume.
- [ ] Gemma 4 E2B answers, including a tool call.
- [ ] Kokoro read aloud several times in a row.

**Other**
- [ ] Chat markdown while it streams: lists, code, quotes, links.
- [ ] Replay a cached cloud voice; play a voice preview in settings.
- [ ] iOS build, then this list again.
- [ ] A release build, opened and used briefly.

G2's and W2's own device checks are in their reports.

## Also noticed

- `pnpm exec drizzle-kit generate` writes a large bogus migration: the
  snapshots in `drizzle/meta/` stop at `0004`. This predates the upgrade.
- `/tmp` on this machine ran out of inodes during this work, which fails
  bundling with "no space left on device". Most were in G2's scratchpad under
  `/tmp/claude-1000/`.
