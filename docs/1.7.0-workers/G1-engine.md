# Worker G1: the engine upgrade (Expo SDK 58, native and app libraries, patches)

You are one of several Orca workers building Open Citadel 1.7.0 in parallel.
Read, in order: `CLAUDE.md`, `V1.7-PLAN.md` (all of it, then section 5 closely),
`docs/1.7.0-research/upgrade-1-expo-native.md`,
`docs/1.7.0-research/upgrade-2-media-ai.md`, and the app-side parts of
`docs/1.7.0-research/upgrade-3-js-server.md`. Those reports are the research;
this file is your task. Where they disagree, `V1.7-PLAN.md` wins.

## The change

Move the **app** to Expo SDK 58 (`expo@~58.1.2`, React Native 0.88.2, React
19.3.0) with the targets and patch verdicts in `V1.7-PLAN.md` section 5:

- the forced native majors in one bump: Gesture Handler 3, Reanimated 4.7.2 /
  worklets 0.13.2, Nitro 0.37.2, screen-transitions 4.2.0, screens, pager-view 9;
- the media and AI native libraries: `@rntp/player` 5.13.0,
  `react-native-executorch` 0.10.7, `react-native-purchases` 11.1.1,
  `react-native-blob-util` 1.2.0, `react-native-enriched-markdown` 1.2.0,
  `@logto/rn` 1.3.0;
- the app's JavaScript libraries and security bumps (`drizzle-orm` 0.45.4,
  `drizzle-kit` 0.31.11, root `zod` 4.6.7, `fast-xml-parser` 5.12.1, root
  `vitest` 4.1.12, react-query, zustand, lucide, hugeicons and the small ones
  in upgrade-3's step 2), and pnpm 10.34.9 (`packageManager`; **not** 11);
- every patch per the verdict table: drop `expo-modules-core`; rewrite
  screen-transitions (folding in `vendor-fixes/`, deleting the Metro redirect
  and `vendor-fixes/`), uniwind, `@rntp/player`, `react-native-executorch`;
  keep svg and bottom-sheet; re-key reorderable-list to 0.18.3. The
  `@openrouter/sdk` patch belongs to worker G2: leave it;
- fingerprinting: delete `.fingerprintignore`, rewrite `fingerprint.config.js`
  on the `balanced` preset as the plan says, mark `TODO-ANDROID.md` §1 closed
  only if you can show matching fingerprints;
- the forced fixes: the Gradle 8.13 pin, `use-player-controls.ts`'s dispatched
  function, async `File.write()`, `RNHostView` `style` in vendored `fab.tsx`
  (edit with a comment saying why), `peerDependencyRules` 57 to 58, removing
  `@react-navigation/elements`, Strict TypeScript API fallout.

Follow the step order in upgrade-1 §5 and upgrade-2's order, committing each
step separately so a bad step can be found by bisecting.

### The Readium fork

`@dr33m/react-native-readium` is the owner's fork
(github.com/dr-33-m/react-native-readium, branch `open-citadel-main`). Clone it
with `gh` into a folder **outside** this repo (for example
`~/orca/workspaces/open-citadel/react-native-readium`). On a new branch, commit
the patch's hand-written parts (upgrade-2 lists them), regenerate nitrogen with
the nitrogen version matching Nitro 0.37.x, and bump the version to
`5.0.0-rc.35`. Build and `pnpm pack` it, and point the app at the tarball with a
`file:` dependency so the app builds against it; then delete
`patches/@dr33m__react-native-readium.patch` and its `patchedDependencies`
entry. **Do not publish to npm and do not push to the fork's
`open-citadel-main`.** When rc.35 is ready, `ask` your coordinator: the owner
publishes it, and the `file:` dependency then becomes `5.0.0-rc.35`.

## What you may edit

The app: root `package.json` (everything except `@tanstack/*` entries),
`pnpm-lock.yaml`, `app.json`, `app.config.js`, `metro.config.js`,
`fingerprint.config.js`, `.fingerprintignore`, `plugins/`, `patches/` (except
the `@openrouter/sdk` patch), `vendor-fixes/`, `src/` where the upgrade forces
it, `TODO-ANDROID.md`, `TODO-reanimated-upgrade.md`.

Not yours: `server/`, `packages/samwell-shared/package.json`, `Dockerfile`,
any `@tanstack/*` version, `src/services/cloud-chat.ts` (worker G2 is
migrating TanStack AI there), and `src/features/billing/` and `src/features/tts/`
beyond what the upgrade forces (worker W2 is redesigning them). If the upgrade
forces a change there, make the smallest one and say so in your report.

## Constraints

- pnpm only (`pnpm exec`, `pnpm dlx`), never npm or npx. `pnpm exec expo
  install` for Expo packages.
- House rules in `CLAUDE.md` apply to any code you touch.
- Do not push, deploy, publish or open a PR. Commit on your own branch; the
  coordinator merges.
- A conflict you cannot settle, or a library that will not build on React
  Native 0.88: `ask` the coordinator rather than pinning around it silently.

## Evidence that it is done

- `pnpm install --frozen-lockfile` succeeds and every remaining patch applies.
- `pnpm exec tsc --noEmit`, `pnpm exec vitest run`, `pnpm exec eslint src`
  clean (or each remaining failure listed with its cause).
- `pnpm dlx expo-doctor@latest` and `pnpm exec expo install --check` results.
- A local Android dev build succeeds: export
  `ANDROID_HOME=$HOME/Android/Sdk ANDROID_SDK_ROOT=$HOME/Android/Sdk
  JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64` first (the shell does not load
  `.zshrc`), then `eas build --local --platform android --profile development`.
  It takes several minutes.
- The fingerprint check from upgrade-1 step E, as far as Linux allows (no iOS
  build here: say so).

## Report

Your `worker_done` report lists: each commit and what it did; each patch's
final state; the checks and their results; what you could not verify; and **the
device test list** for the owner (upgrade-1 step C and upgrade-2's per-step
tests), since device passes on the Galaxy A33 and an iPhone are the owner's.
