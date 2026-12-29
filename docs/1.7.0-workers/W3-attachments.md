# Worker W3: image attachments in chat

You are one of several Orca workers building Open Citadel 1.7.0 in parallel.
Read, in order: `CLAUDE.md`, `DESIGN.md`, `V1.7-PLAN.md` (all of it, then
section 2 and the contracts at the end closely),
`docs/1.7.0-research/3-attachments.md` (**ignore its PDF and audio parts**:
the owner wants images only), and `docs/1.7.0-workers/reports/G1-report.md` and
`G2-report.md`: both have merged, so you are on Expo SDK 58 and TanStack AI 1.x
and the research's SDK 57 and 0.40 notes are out of date. **Load the
`open-citadel-design` and `open-citadel-structure` skills before writing any
UI.** Where documents disagree, `V1.7-PLAN.md` wins.

## The change

1. **Shared rules**, in `packages/samwell-shared/src/attachments.ts` (G2
   started it with the token estimate): the limits (4 images a message, 1.5 MB
   decoded each, jpeg, png or webp), the history window and the stand-in line.
   One copy of each, used by app and server. MCP results with images use the
   same ones (worker W4; if its branch has merged and has its own stand-in,
   make it use yours).
2. **The phone** downscales to a 1568 px long edge, JPEG about 0.8, and sends a
   TanStack `ImagePart` with base64 data. New native modules:
   `expo-image-picker` and `expo-image-manipulator`, added with
   `pnpm exec expo install`, with their permissions and plain permission copy.
3. **History.** Images are re-sent only for the two most recent user turns that
   carry one; older ones become the one-line stand-in. Compaction summaries say
   a photo was there and never carry its bytes.
4. **Keeping them.** Files stay on the phone and are deleted with their chat. A
   reopened chat shows them. `drizzle-kit generate` currently writes a large
   bogus migration (the snapshots stop at `0004`, see G1's report): write the
   migration the way the later ones were written, and test it on an existing
   database.
5. **The server** checks every image in a request and refuses what breaks the
   limits. The 8 MB body limit on `/chat/http` is too small for the plan's caps
   (four 1.5 MB images are 8 MB as base64 before anything else, and two turns
   are re-sent): derive the limit from the shared constants. `/onboarding/chat`
   has no limit at all: give it one.
6. **A brain that can see.** Verify that a request with an image only lands on
   a vision-capable model under the Auto Router, and constrain it if not. This
   goes **through the request options function worker W1 is rewriting**
   (`server/src/chat/model-request.ts`), not beside it. W1 has not merged: do
   everything else first, then `ask` your coordinator, who will tell you when it
   has. W1 also retries a refused request on a fixed cheap model: that model has
   to take images too, or the retry must pick one that does. The router cannot
   be tested live without an OpenRouter key: `ask` if you need it.
7. **Cloud only.** On-device Gemma cannot take images. On local Samwell the
   photo choice says so and offers the way to Cloud, and a chat with photos
   still works there, with the stand-in.
8. **The UI.** A Photo choice in the toolbox (library and camera), chips with a
   thumbnail and a remove control above the composer, photos in the reader's
   bubble, tap to open. Sending photos with no text is allowed. Refused or
   failed picks are toasts with a `key`, and what was typed is kept. Use the
   shared pieces the app already has.

## What you may edit

`packages/samwell-shared/src/attachments.ts`, `server/src/chat/request.ts` and
what wiring forces elsewhere in `server/src/` (`model-request.ts` only after W1
has merged), `server/src/compaction-summary.ts`, `src/features/chat/`, the chat
composer and bubble components, `src/stores/`, `src/services/` for chat and
attachments, `src/db/`, `drizzle/`, root `package.json` (the two new modules
only), `pnpm-lock.yaml`, `app.json`. Workers W1 (router, brain picker removal)
and W4 (MCP connectors) are editing `stores/chat.ts`, `cloud-chat.ts`, the
chat feature and the server now: keep your edits in shared files tight. Not
yours: `src/features/billing/`, `server/src/connectors/`, metering.

## Constraints

- pnpm only, never npm or npx.
- House rules in `CLAUDE.md`. Copy in plain English, **no em dashes in
  user-facing copy**, Samwell is "he". Icons from `@/components/icons`.
- Do not push, deploy, publish or open a PR. Commit on your own branch in
  steps; the coordinator merges.
- Never log image data.
- Delete large temporary trees (unpacked images, copied `node_modules`) when
  you are done with them: `/tmp` on this machine has run out of inodes once.

## Evidence that it is done

- `pnpm exec tsc --noEmit`, `pnpm exec vitest run`,
  `pnpm exec eslint src server/src packages` and `pnpm server:build`. The
  baseline before your work is 2 type errors (`color-swatch.tsx`,
  `ui/gold-button.tsx`), 1 failing test (`tts-route.test.ts`, "believes a cost
  of nothing...") and 103 lint errors: add none.
- A local Android dev build succeeds: export
  `ANDROID_HOME=$HOME/Android/Sdk ANDROID_SDK_ROOT=$HOME/Android/Sdk
  JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64` first, then
  `eas build --local --platform android --profile development`.
- Tests for: the limits (each refusal), the history window and stand-in, the
  body limit with a full load of images, an image turn through to the request
  sent upstream, the vision constraint, and the migration.

## Report

Write it to `docs/1.7.0-workers/reports/W3-report.md`, commit it, and give its
path in `worker_done`: each commit; how vision routing was proved; what you
could not verify; and the device tests for the owner.
