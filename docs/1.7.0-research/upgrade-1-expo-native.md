# Upgrade 1: Expo SDK 58 and the native core

Research only, checked live on 2026-12-10 against npm, GitHub and the package tarballs. Nothing in the repo was changed.

## Recommendation

**Go to SDK 58 (`expo@~58.1.2`, `latest` on npm since 2026-09-29, announced 2026-10-15).** SDK 59 appeared on npm under `next` on 2026-12-09 (RN 0.89) with no announcement yet. Leave it alone for 1.7.0.

SDK 58 brings **React Native 0.88.2 and React 19.3.0**. The RN jump forces several majors to move together, so the native step has to be one atomic bump:

- Gesture Handler 2 to 3. v2.33.0 says "React Native 0.87 is the last React Native version supported by the 2.x line".
- Worklets 0.13 and Reanimated 4.7.
- Nitro to 0.36.2 or later. RN 0.87+ support came in 0.36.2 ([nitro#1437](https://github.com/mrousavy/nitro/issues/1437)).
- screen-transitions 4.2.0. Expo Router 58 moved preloaded routes into `state.routes`, and 4.0.0 draws them as active ([#157](https://github.com/eds2002/react-native-screen-transitions/issues/157)).

Some JS-only work can land first on SDK 57 (see the upgrade order below).

**Top risks**

1. **The Android build pins Gradle 8.13.** `plugins/withGradleVersion.js` is set to `"8.13"` in `app.json`. RN 0.88's Gradle plugin uses **AGP 9.2.1**, which needs Gradle 9, and the SDK 58 template ships 9.4.1. Drop the pin, or the build fails. The template also sets `android.builtInKotlin=false` and `android.newDsl=false`, which keeps most third-party libraries building under AGP 9.
2. **Readium is generated with nitrogen 0.35** (`@dr33m/react-native-readium` devDeps). Nitro must be 0.36.2 or later for RN 0.88, and generated code should match the runtime. Plan a readium fork release regenerated with nitrogen 0.37.x.
3. **Gesture Handler 3.** The builder API (`Gesture.*`, `GestureDetector`, `State`) still works: v3's `GestureDetector` hands builder gestures to the legacy detector. But `ScrollView`, `TextInput` and `Pressable` imported from RNGH are now rewritten v3 components; the old ones are `Legacy*`. We import those in 24 files, including `pull-to-sync`, `use-pull-gesture`, highlight notes and the scrubber. Expect behaviour changes, not compile errors.
4. **Reanimated 4.7 makes the new layout-animation engine the default** (4.7.0 notes), and we have about 100 `entering=`/`exiting=`/`layout=` sites. 4.7.2 cherry-picks a dozen Android layout-animation crash fixes. Take 4.7.2 / 0.13.2 rather than the SDK pins 4.7.1 / 0.13.0. `USE_LEGACY_LAYOUT_ANIMATIONS_PROXY` is the fallback.
5. **Router 58 rewrote navigation core.** `src/features/podcasts/hooks/use-player-controls.ts:34` calls `navigation.dispatch((state) => CommonActions.reset(...))`, and "Dispatch functions are no longer supported". It must be rewritten.
6. **Strict TypeScript API is now the default.** There are 24 refs in 22 files typed `useRef<View>`-style that tsc may reject, and `findNodeHandle` in `use-sheet-text-input.ts` needs checking.

## 1. What "removes the fingerprinting issue" means

`expo@58` depends on `@expo/fingerprint@^0.22.0`. In 0.21.0 the default preset became **`balanced`** ([#47668](https://github.com/expo/expo/pull/47668)), with a new `package` source type ([#47667](https://github.com/expo/expo/pull/47667)). The SDK 58 notes say: "Bumping a version, or changing files inside node_modules, no longer means a new fingerprint … hashes native modules by package name and version instead of their files and directories."

I confirmed this in the 0.22.0 source (`build/Presets.js`, `sourcer/Utils.js`). Under `balanced`, `nativeModuleSourceType` and `configPluginSourceType` are `'package'`, so an autolinked module under `node_modules` is hashed as `{name, version}` only. That removes both failure classes in `TODO-ANDROID.md` §1:

- Gradle stripping `package=` from library `AndroidManifest.xml` files;
- `react-native-executorch` postinstall output (`third-party/**`, `rne-build-config.json`, `._*` AppleDouble files) drifting between checkouts.

**What can go, and what must stay or change**

- **`.fingerprintignore`: delete it.** Every entry is inside a `node_modules` package directory, which `balanced` no longer reads. Local modules (`modules/exit-info`, `plugins/`) are outside `node_modules` and are still hashed file by file.
- **`fingerprint.config.js` `extraSources`: keep.** The `react-native-executorch` and `enriched-markdown` blocks live in our `package.json`, not in `node_modules`, and decide what gets compiled.
- **`fingerprint.config.js` `sourceSkips`: rewrite.** `Options.js` spreads the config over the preset, so naming `sourceSkips` **replaces** balanced's skips rather than adding to them. As written it would quietly put back `ExpoConfigVersions`, `ExpoConfigRuntimeVersionIfString`, `EasJson`, `Easignore` and `AutolinkingConfigPaths`. Set `preset: 'balanced'` and list balanced's six skips plus `ExpoConfigExtraSection`. Drop `ExpoConfigVersions` only if a version bump should still cut a new runtime.
- **`patches/` is still hashed as one directory** (`sourcer/PatchPackage.js`). A patch still changes the runtime version, so `metro.config.js`'s reason for keeping screen-transitions' fix outside `patches/` still holds for future OTA fixes. For this store release that does not matter.
- **New blind spot.** A native change in `node_modules` without a version bump no longer changes the runtime. For example, re-packing the readium fork at the same `5.0.0-rc.34`. Always bump fork versions.
- **One-time hash change.** 0.22.0 sorts by code point ([#53968](https://github.com/expo/expo/pull/53968)), so the hash moves once anyway. That is fine in a store release.
- Keep `scripts/fingerprint-diff.sh`. `TODO-ANDROID.md` §1 can be marked closed once an Android build followed by an iOS fingerprint matches.

## 2. Package table

"SDK 58" is from `expo@58.1.2/bundledNativeModules.json`.

| package | now | target (SDK 58 / latest) | breaking changes that touch us | patch verdict |
|---|---|---|---|---|
| expo + expo-* (28 pkgs) | 57.0.x | ~58.x per SDK (expo 58.1.2) | `File.write()` now async: 6 call sites (`track-file.ts`, `lengths.ts`, `audio-cache.ts`, `use-voice-preview.ts`). `expo-file-system/legacy` still ships (31 files use it). `expo-sqlite` libSQL removed (unused). Notification foreground default (we don't import it; it stays for `expo-application`, still a dependency in 58). `@expo/ui` Android `RNHostView` `style` removed (`components/ui/fab.tsx:1007`, vendored, edit with a comment). iOS `Host` now top-aligns (button, select, popover). | `expo-modules-core.patch`: **drop**. Upstream moved to `runSync` ([#48691](https://github.com/expo/expo/pull/48691), 58.0.0). 58.2.1 has no `executeSync` and needs worklets `>=0.13.0`. |
| expo-router | 57.0.17 | 58.0.35 | dispatch functions; `CommonActions.reset` needs full state; preloaded routes in `routes`; `freezeOnBlur` off. Our `expo-router/react-navigation` imports (ThemeProvider, useFocusEffect, useIsFocused, useRoute) survive. | none |
| @expo/fingerprint (transitive) | 0.20.11 | 0.22.0 | balanced default (see §1) | rewrite `fingerprint.config.js`, delete `.fingerprintignore` |
| react-native / react / react-dom | 0.86.3 / 19.2.3 | 0.88.2 / 19.3.0 | Strict TS API default; removed `InteractionManager`, `Touchable` root export, `Modal animated`, some `StatusBar` props (none used); AGP 9.2.1 | n/a |
| @types/react | ~19.2.2 | ~19.3 (19.3.3) | none | n/a |
| eslint-config-expo | ~57.0.2 | ~58.0.4 | eslint `>=8.10` | n/a |
| react-native-reanimated | 4.6.0 | SDK 4.7.1, **use 4.7.2** (latest 4.8.1) | `USE_SYNCHRONIZABLE_FOR_MUTABLES` removed (always on); new layout-animation engine default; RN 0.86–0.88 | none |
| react-native-worklets | 0.12.1 | SDK 0.13.0, **use 0.13.2** | none for us (we only use `scheduleOnRN`) | none |
| react-native-gesture-handler | ~2.32.0 | ~3.3.0 (latest 3.5.1) | rewritten `ScrollView`/`TextInput`/`Pressable`; builder API kept | none |
| react-native-screens | ~4.26.2 | ~4.31.0 (router 58 needs ^4.30.1) | none listed | none |
| react-native-safe-area-context | ~5.7.0 | ~5.11.1 | web insets now from CSS env (web only) | none |
| react-native-keyboard-controller | 1.21.9 | 1.22.7 (latest 1.25.0) | none listed | none |
| react-native-pager-view | 8.0.2 | 9.0.7 (latest 10.0.3) | 9.0 rebuilt Android on Jetpack Compose; 9.0.1 fixes AGP 9 Kotlin. Test `hub-pager.tsx`. | none |
| react-native-svg | ^15.15.4 | 15.16.0 (latest 15.16.2) | none | `react-native-svg.patch`: **keep**. 15.16.2 still dispatches `SvgOnLayoutEvent` synchronously from `setClientRect`. Related: [svg#3116](https://github.com/software-mansion/react-native-svg/issues/3116) (open). Hunk context unchanged, so it should still apply. |
| react-native-view-shot | 5.1.0 | 6.1.1 (latest 6.4.0) | 6.0 needs RN ≥0.80; `captureRef(png, tmpfile)` unaffected | none |
| react-native-web | ~0.21.0 | ~0.21.4 | none | none |
| @react-native-async-storage/async-storage | 2.2.0 | 2.2.0 | stay on 2.x: `@logto/rn` peer `<3` | none |
| @react-native-masked-view/masked-view | 0.3.2 | 0.3.2 | none | none |
| @react-navigation/native | ^7.3.18 | 7.5.3 | peer of expo-observe and screen-transitions only | none |
| @react-navigation/elements | ^2.9.40 | (2.9.47) | **Nothing imports it** (listed since the initial commit). Candidate to remove. | none |
| react-native-nitro-modules | ^0.35.9 | **≥0.36.2, prefer 0.37.2** | RN 0.87+ fix in 0.36.2, RN 0.88 in 0.37.2; readium must be regenerated | none |
| react-native-teleport | ^1.2.0 | 1.3.0 | none (measure/Pressable fixes) | none |
| react-native-screen-transitions | ^4.0.0 | **4.2.0 (required)** | router 58 integration; `ActivityScreen` moved to `src/navigators/blank-stack/components/activity/activity-screen.tsx` and is **still unguarded** (`scene.descriptor`), so the `metro.config.js` redirect would silently stop matching | `react-native-screen-transitions.patch`: **rewrite** against 4.2.0 (`readInitialValue` still uses `runOnUISync` upstream), and **fold the `vendor-fixes/` guard into it**. Delete the metro redirect and `vendor-fixes/`, since a store release lets patches change the runtime. |
| react-native-reorderable-list | 0.18.2 | 0.18.3 | 0.18.3 only fixes drop-in-own-slot (#75); GH3 issue [#78](https://github.com/omahili/react-native-reorderable-list/issues/78) (RefreshControl, Android) | `react-native-reorderable-list@0.18.2.patch`: **keep, re-key** to `@0.18.3`. `createCellKey` still appends `#mark` upstream. |
| @gorhom/bottom-sheet | ^5.2.14 | 5.2.14 (no release since May) | builder API works under GH3; [#2785](https://github.com/gorhom/react-native-bottom-sheet/issues/2785) deps warnings | `@gorhom__bottom-sheet.patch`: **keep**. [#2702](https://github.com/gorhom/react-native-bottom-sheet/issues/2702) was closed as stale and the fix PR [#2727](https://github.com/gorhom/react-native-bottom-sheet/pull/2727) is unmerged. `State` is still exported by GH3. |
| @shopify/flash-list | ^2.0.2 | ~2.3.2 (latest 2.3.3) | none listed | none |
| uniwind | ^1.11.0 | 1.14.1 | none | `uniwind.patch`: **rewrite**. The `useCSSVariable` hunk is obsolete: upstream now derives the value during render ([#660](https://github.com/uni-stack/uniwind/pull/660), in 1.12.0), and that hunk will not apply. Keep the `ScopedTheme` hunk: 1.14.1 still keys the value on the parent context, and the context shape is unchanged. Re-test `components/theme-scope`. |
| tailwindcss | ^4.3.3 | 4.3.5 | none | none |

**`pnpm.peerDependencyRules.allowedVersions`**: keep, change `"57"` to `"58"` for `expo-crypto`, `expo-secure-store` and `expo-web-browser`. `@logto/rn@1.3.0` (latest) still declares `<58`.

**`expo.install.exclude`**: keep it for reanimated and worklets if you take 4.7.2 / 0.13.2. Otherwise remove it and take the SDK pins.

## 3. Reanimated deadlock fix

Yes. [PR #9903](https://github.com/software-mansion/react-native-reanimated/pull/9903) merged 2026-08-13, before 4.7.0 (2026-09-18). I checked the 4.7.1 source: `ShadowTreeRegistry().enumerate` runs only in the `ReanimatedCommitHook` constructor, and `shadowTreeWillCommit` registers just the committing tree.

`getSync` still exists in worklets 0.13 (`memory/types.ts`). That matters because the screen-transitions patch's `typeof getSync` guard falls back silently.

**Caveat.** In worklets 0.12.1 and 0.13.0 a guest's `getSync` is `runOnRuntimeSyncFromId(hostId, get)` (`shareableGuestUnpacker.native.ts:125`), which is also a synchronous hop to the UI runtime. That does not match the patch comment's "non-blocking read". The crash data says the patch helped, but re-check it on device.

## 4. Other risks

- **Legacy architecture**: not relevant (`newArchEnabled=true`). **expo-av**: not used.
- **R8** is now on by default: we already enable it, and `withR8KeepRules` stays.
- **iOS** now uses a scene delegate: none of our plugins touch `AppDelegate`. iOS min is 16.4; we target 17.0.
- **Android `expo-modules-core` now ships prebuilt binaries.** With its patch dropped we get the prebuilt path. Gradle falls back to building from source if the sources differ.
- **`NODE_ENV` is now set per command**, and `.env` loads in that mode. Check `app.config.js` env reads during `eas build --local`.
- **`tsconfig.json` `paths` into screen-transitions' `lib/typescript`** still resolve in 4.2.0.
- **Not mine but blocking**: other native libraries must build under AGP 9 / RN 0.88: readium, `@rntp/player`, executorch, blob-util, purchases, enriched-markdown. Their patches need the same check.

## 5. Upgrade order

**Step A, on SDK 57, JS only. Verify on the existing dev build with no rebuild.**

1. Bump screen-transitions to 4.2.0 (it supports router 56–58). Regenerate its patch and fold in the activity-screen guard. Remove the metro redirect and `vendor-fixes/`.
2. Bump uniwind to 1.14.1 with the trimmed patch.
3. Bump reorderable-list to 0.18.3 and re-key its patch.
4. Rewrite `use-player-controls` to dispatch a plain `CommonActions.reset` built from `navigation.getState()`.
5. Remove `@react-navigation/elements`.

Checks: `pnpm exec tsc --noEmit`, `pnpm exec vitest run`, `pnpm exec eslint src`. Then push/pop deep stacks, reorder Up Next, and switch themes.

**Step B, the SDK 58 native bump, in one commit.**

1. `pnpm exec expo install expo@~58.1.2 --fix`.
2. Set reanimated 4.7.2 and worklets 0.13.2 by hand. Set nitro 0.37.2 and pick up the regenerated readium release. Bump `@types/react`.
3. Drop `expo-modules-core.patch` and its `patchedDependencies` entry.
4. Remove the Gradle 8.13 pin.
5. Change `allowedVersions` to 58.
6. Rewrite `fingerprint.config.js` and delete `.fingerprintignore`.

Then fix tsc fallout: ref instance types, `File.write` to `writeSync` or `await`, and `RNHostView` `style` to `modifiers`.

Checks: tsc, vitest, eslint, `pnpm dlx expo-doctor@latest`, `pnpm exec expo install --check`.

**Step C, local Android dev build:** `eas build --local --platform android --profile development`. This is the real gate (AGP 9, nitro, readium, executorch).

Device pass on the Galaxy A33:

- sheets dragged open and shut (bottom-sheet patch);
- screen transitions, and the reader during transitions (svg patch);
- layout animations;
- `hub-pager`;
- the scrubber, pull-to-sync, swipe-to-dismiss and highlight notes (GH3 `ScrollView` and `Pressable`);
- quote export (view-shot);
- the chat keyboard.

**Step D, local iOS build**, then the same pass.

**Step E, fingerprint proof.** Run `pnpm exec fingerprint fingerprint:generate --platform ios` before and after an Android build. The hashes must match. Then build the release (R8) and smoke-test it.

## Sources

- [Expo SDK 58 changelog](https://expo.dev/changelog/sdk-58)
- [How to upgrade to SDK 58](https://expo.dev/blog/how-to-upgrade-to-sdk-58)
- [expo-router 58 CHANGELOG](https://github.com/expo/expo/blob/sdk-58/packages/expo-router/CHANGELOG.md)
- [@expo/fingerprint CHANGELOG](https://github.com/expo/expo/blob/sdk-58/packages/@expo/fingerprint/CHANGELOG.md)
- [RNGH 3 upgrade guide](https://docs.swmansion.com/react-native-gesture-handler/docs/guides/upgrading-to-3)
- [RNGH v2.33.0](https://github.com/software-mansion/react-native-gesture-handler/releases/tag/v2.33.0)
- [Reanimated 4.7.0](https://github.com/software-mansion/react-native-reanimated/releases/tag/4.7.0)
- [Reanimated 4.7.2](https://github.com/software-mansion/react-native-reanimated/releases/tag/4.7.2)
- [nitro v0.36.2](https://github.com/mrousavy/nitro/releases/tag/v0.36.2)
- [screen-transitions v4.2.0](https://github.com/eds2002/react-native-screen-transitions/releases/tag/v4.2.0)
- npm tarballs: expo@58.1.2, expo-modules-core@58.2.1, @expo/fingerprint@0.22.0, react-native-reanimated@4.7.1, react-native-worklets@0.13.0, uniwind@1.14.1, react-native-svg@15.16.2, react-native-reorderable-list@0.18.3, @react-native/gradle-plugin@0.88.2
