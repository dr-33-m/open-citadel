# W3 report: image attachments in chat

Branch `dr-33-m/w3-attachments`. Done and committed. The integration branch
(W1, W4 and W4's follow-up) is merged in. Nothing pushed or deployed, and no
OpenRouter request was made.

The Android dev build succeeds. **Nothing has been seen on a phone or an
emulator**, and there is no iOS build.

## Before shipping: your steps

1. **Run the vision probe** (a few US cents). Nothing about photos has been
   seen against the real service.

   ```bash
   OPENROUTER_API_KEY=sk-or-... node docs/1.7.0-workers/reports/W3-probe-vision.mjs
   ```

   **A** is what the server sends for a turn with a photo. It must say `PASS`:
   the model is on our list and it says the square is red. If A fails with a
   404, the list matches nothing under zero retention; the server would still
   answer, on its own model, but every photo turn would take two requests.
   **B** is the router with no list, for information: if it always sees too, the
   list can be dropped later.
2. **Deploy a preview server** from this branch and point a new development
   build at it. The app and server changed together.
3. The device tests at the end.

## Commits

| Commit | What |
|---|---|
| `05b22c5` | The shared limits, history window and stand-in; the server checks; the body limits; compaction reads a photo as a line |
| `7380abe` | The two native modules and permissions; migration 0031; files per chat; photos sent to the cloud; the stand-in on device |
| `a04d9ed` | Merge of the integration branch (W1). Two small conflicts, in `cloud-chat.ts` and its test |
| `b1b06b7` | The vision constraint, through `modelOptionsFor` |
| `58570c7` | The UI |
| `37ec85f` | Merge of the integration branch (W4). No conflicts |
| `2c0705f`, `bcffe89` | A connector's image uses the shared stand-in |
| `6087ccb` | A photo that cannot be saved keeps what was typed |
| `7213165` | Tests for the downscale and the pick |
| `afa470f` | Merge of W4's follow-up. No conflicts |
| the last one | This report and the probe |

## What it does

- **Rules, once** (`samwell-shared/src/attachments.ts`): 4 images a message,
  1.5 MB decoded each, jpeg, png or webp; photos re-sent for the 2 latest turns
  that have any, the one being sent counted; one stand-in line,
  `[A photo was here. You cannot see it.]`, for older turns, summaries,
  on-device Samwell and connector results.
- **Phone:** long edge to 1568 px, JPEG 0.8 (0.6, then 0.4, if still too big).
  Library through the system picker, which needs no permission; the camera asks.
  Android gains `CAMERA` only; the microphone permission the picker would add is
  blocked.
- **Kept:** files under `documents/chat-images/<chat>/`, rows in a new
  `chat_images` table, both deleted with the chat.
- **Server:** both chat routes refuse bad attachments with
  `400 attachment_refused` and a reason. Audio, video and documents are refused;
  so is any image in the introduction. `/chat/http` takes 20 MB (8 images at
  their largest, plus 4 MB of words); `/onboarding/chat` takes 4 MB.
- **UI:** a Photo tile in the toolbox (under both tabs), then library or camera;
  thumbnails with a remove button above the field; photos in your bubble, tap to
  open; send with no words. On-device the tile says "Cloud only" and offers the
  cloud. Every refusal is a toast.

## Vision routing: how it was proved

A request with an image in it carries
`plugins: [{ id: 'auto-router', allowed_models: [...] }]`, listing the rows in
the server's `cloud_models` that read images and call tools, plus the retry
model. OpenRouter calls that list
["a hard restriction"](https://openrouter.ai/docs/guides/routing/routers/auto-router#allowed-models).
Its docs say the router also narrows by "model capabilities", but promise
nothing about images, so we do not lean on that.

Proved in `server/src/__tests__/chat-router.test.ts`, which drives `/chat/http`
with only OpenRouter faked:

- the picture leaves as an inline `image_url`, after the words;
- the list holds every seeing model and no blind one, with `zdr` and
  `max_price` still set;
- it still applies when only an earlier turn has the photo;
- a refused request is retried on `z-ai/glm-5.3-flash`, with the picture and no
  list;
- no part of the picture is logged;
- turns without images are sent exactly as before (W1's tests, unchanged).

**Not proved:** that OpenRouter honours it. That is the probe.

**Worth knowing:** a chat that has had a photo keeps sending it (the plan's
window), so that chat stays on this shorter list from then on. The list is the
database's rows: add a model with the admin API and photos can reach it. Check
the production rows hold more than a couple of seeing models.

## Choices I made that you might change

- The stand-in is worded to fit both a reader's photo and a connector's image.
- Compaction checkpoints no longer fingerprint image bytes. Otherwise every
  photo leaving the window would cost a new summary of the whole chat.
- The migration is `0031`, written by hand like the later ones. Any other branch
  adding a migration has to take `0032`.

## Checks

On the final merge.

| Check | Result |
|---|---|
| `tsc --noEmit` | 2 errors, both baseline |
| `vitest run` | 2250 pass, 1 fails (the baseline `tts-route` one) |
| `eslint src server/src packages` | 103 errors, 27 warnings: the baseline |
| `pnpm server:build` | Passes |
| `expo export --platform android` | Passes |
| `eas build --local --platform android --profile development` | **Succeeds** (`~/.cache/oc-w3-dev.apk`; built before the last two JavaScript-only changes) |
| Import cycles in the touched folders | None |

New tests: each refusal, in the shared check and through the routes; the history
window and stand-in; both body limits, and a full load of 8 largest images; an
image turn from `sendCloudChatTurn` to the wire, and from the route to
OpenRouter; the vision constraint; the migration run over a database made by the
old chain with a chat in it; the pick and downscale with the phone's libraries
faked.

`cloud-turn.test.ts`, "pauses a model that keeps asking for the same thing", is
still flaky: it fails on untouched code too when its `describe` runs alone. W1
reported the same.

## Not verified

- Any screen. The UI has only been type-checked and bundled.
- The real picker, camera, downscale, file moves or permission prompts.
- The migration on a real phone's database (tested on Node's SQLite).
- iOS: no build.
- Any live OpenRouter call, and no `docker build`.
- If Android closes the app while the camera is open (low memory), that photo is
  lost and has to be taken again.

## Device tests

Galaxy A33 and an iPhone, a new build, against a preview server.

**Update**
- [ ] Install over a build that already has chats. They are all there and open.

**Adding**
- [ ] Toolbox > Photo > Choose from your photos. Pick one: a thumbnail appears
  above the field. Remove it with its X.
- [ ] Pick several at once. With four added, the tile says "4 of 4" and a tap
  says you can send 4 at a time.
- [ ] Take a photo. The permission prompt reads sensibly. It arrives the right
  way up, portrait and landscape.
- [ ] Refuse the camera permission: a toast, with a way to Settings. What you
  typed is still there.
- [ ] A very large photo, a panorama, a screenshot, and a HEIC photo on iPhone.
- [ ] With the keyboard up, the thumbnails are visible and the last message is
  not hidden behind the card.

**Sending**
- [ ] Send one with a question: he describes it. Tap the brain under the reply
  and note which model answered.
- [ ] Send a photo with no words. The history list shows "Photo", and the chat
  gets a sensible title.
- [ ] Tap a photo in your bubble: it opens whole. The X and Android's back both
  close it.
- [ ] Ask something that makes him use a tool in a chat with a photo.
- [ ] Send photos in three separate messages, then ask about the first: he says
  he cannot see it any more.
- [ ] In aeroplane mode mid-send, then hold the message and Resend: the photo
  goes with it.

**Keeping**
- [ ] Close the app, reopen the chat: the photos are there.
- [ ] Delete the chat, then check the app's storage does not keep growing.

**On-device Samwell**
- [ ] The Photo tile says "Cloud only". Tapping it offers Samwell Cloud, and
  that switches.
- [ ] Open a chat that has photos and keep talking: it works.
