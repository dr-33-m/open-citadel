# 1.7.0 device checklist

Every worker's device tests in one place, for the Galaxy A33 and an iPhone.
Nothing in 1.7.0 has been run on a device yet, and there is no iOS build.

## Setup

- Android dev build with everything in it: `~/.cache/oc-w3-dev.apk`. Install it
  over a copy that already has books and chats.
- Copy `.env` from the main checkout into this worktree, then run Metro here.
- Parts 2 to 6 need a preview server deployed from this branch. For part 6 it
  also needs `CONNECTOR_TOKEN_KEY` and `CONNECTOR_PUBLIC_URL`.
- Make an iOS build and go through the list again on the iPhone.

## 1. The engine (no preview server needed)

**Start and update**
- [ ] Cold start. Installed over an older build, all books and chats are there and open.
- [ ] Sign in and out.

**Screens and gestures**
- [ ] Push and pop deep stacks quickly, also while books sync. No crash.
- [ ] Sheets dragged open and shut.
- [ ] Layout animations look right (if not: `USE_LEGACY_LAYOUT_ANIMATIONS_PROXY`).
- [ ] Swipe between the hub's pages.
- [ ] Scrubber, pull to sync, swipe to dismiss, highlight notes.
- [ ] Reorder Up Next.
- [ ] Switch theme, from Settings and with the hub open.
- [ ] The chat keyboard.
- [ ] Export a quote as an image.
- [ ] Android: a floating button menu shows its icons.

**Reader**
- [ ] Open a book; turn pages by swipe, edge tap and contents jump.
- [ ] Read aloud with the phone voice, Kokoro and a cloud voice: highlighting and page turns.
- [ ] Enter and leave a book during transitions.

**Audiobooks and podcasts**
- [ ] Lock screen play, pause, skip, scrub, and the chapter's clock.
- [ ] Android: the Highlight button works and fills.
- [ ] iOS: sentences run on without the play button blinking.
- [ ] Jump to another sentence while paused: it stays paused.
- [ ] An episode resumes where it was left.
- [ ] Scrub an episode that had no scrubber before.
- [ ] Tap the notification: the right screen opens.
- [ ] Change the skip lengths: the lock screen follows.
- [ ] Headset buttons.
- [ ] Stop a book from the reader, go back: no empty player.

**On-device Samwell**
- [ ] A model already downloaded is still there.
- [ ] Download a model from scratch. Background the app part way, return, and it resumes.
- [ ] Gemma answers, including a tool call.
- [ ] Kokoro read aloud several times in a row.
- [ ] The Brain tile and picker are there, and a thought sheet reads "Thought for N seconds".

**Other**
- [ ] Chat markdown while it streams: lists, code, quotes, links.
- [ ] Replay a cached cloud voice; play a voice preview in Settings.
- [ ] A release build, opened and used briefly.
- [ ] A 1.6 build against production still works as before.

## 2. Chat and the router

- [ ] `curl <server>/health` shows `routerModel: openrouter/auto`.
- [ ] Ask something quick, then something hard. The brain icon under each reply names a model.
- [ ] Reopen the app: both still say it.
- [ ] Each turn has a `[Router]` line in the server log. Neurons spent match OpenRouter's activity page (dollars ÷ 0.0008, rounded up).
- [ ] A few messages in one chat: `cached=` is above zero on a Claude turn. Count how often `served=` changes.
- [ ] Ask whether you have a particular book (a device tool).
- [ ] Ask something needing a web search: it appears as it is written, with sources.
- [ ] Delete a highlight through Samwell: **Allow** deletes it; **refuse** deletes nothing; **stop** while the card is up ends the turn.
- [ ] Aeroplane mode mid-answer: "Reconnecting…", then it finishes. Try once during a tool step.
- [ ] Balance at 20 neurons: he still answers. At 1: he still answers (`price_retry` in the log). At 0: "out of Neurons" with an offer of more.
- [ ] Settings > Samwell > Cloud shows the one BRAIN line. The Samwell toolbox has no Brain tile on Cloud.
- [ ] Compass, a new chat's title, tag suggestions and a goal's takeaway still work.
- [ ] Onboarding on a fresh account: say yes to a card; his goodbye appears once.
- [ ] Play a cloud voice and run one transcription.

## 3. Plans and paywall

- [ ] **First-time buyer** (Samwell page, Settings > Samwell > Cloud, Reading voice > Cloud): Maester alone, price shimmers then lands, price terms and legal links on screen. MORE NEURONS shows three sizes; the back row and Android back both return.
- [ ] **Maester, low** (250 neurons or fewer): MORE NEURONS under the meter opens on Grand Maester with NOT NOW. A chat turn at zero offers an upgrade once per period.
- [ ] **Maester, not low:** the sizes, with the date extra neurons start on Android.
- [ ] **Grand Maester:** own row plus Archmaester. **Archmaester:** no buy button, CLOSE.
- [ ] **Insider:** "Maester is yours until {date}", MORE NEURONS still there. Buy a bigger plan over it on Android.
- [ ] **Offline on a fresh install:** the card stays, TRY AGAIN where the price was.
- [ ] The paywall opened from a voice failure in the reader; an insider code redeemed inside the paywall.
- [ ] Small phone, large text: the pinned footer fits and the content scrolls.
- [ ] RevenueCat test store, both platforms: buy Maester, upgrade, downgrade, restore. Check the balance after each.

## 4. Voices

- [ ] The picker shows these hours:

| Plan | Kokoro | Google | ElevenLabs |
|---|---|---|---|
| Maester | 60 H | 2.4–3.7 H | 54 MIN–1.9 H |
| Grand Maester | 239 H | 9.8–15 H | 3.7–7.4 H |
| Archmaester | 717 H | 29–44 H | 11–22 H |

- [ ] An ElevenLabs voice plays on a Maester account.

## 5. Photos in chat

- [ ] Toolbox > Photo > Choose from your photos: a thumbnail appears; remove it with its X.
- [ ] Pick four: the tile says "4 of 4" and a fifth is refused.
- [ ] Take a photo, portrait and landscape. The permission prompt reads well.
- [ ] Refuse camera permission: a toast with a way to Settings; typed text is kept.
- [ ] A very large photo, a panorama, a screenshot, and a HEIC photo on iPhone.
- [ ] Keyboard up: thumbnails visible, last message not hidden.
- [ ] Send with a question: he describes it. Send with no words: the history shows "Photo" and the title is sensible.
- [ ] Tap a photo in your bubble: opens whole; X and Android back close it.
- [ ] A tool use in a chat with a photo.
- [ ] Photos in three separate messages, then ask about the first: he says he cannot see it any more.
- [ ] Aeroplane mode mid-send, then Resend: the photo goes with it.
- [ ] Reopen the app: photos are there. Delete the chat: storage does not keep growing.
- [ ] On-device: the Photo tile says "Cloud only" and offers Cloud. A chat with photos still works.

## 6. Connectors

- [ ] Signed out: Settings > Connectors says "Sign in to connect".
- [ ] Signed in: CONNECT, consent sheet, allow in the browser: back in the app, card says connected.
- [ ] Close the browser without allowing: no error. Refuse on Buffer's page: a toast.
- [ ] "What have I got scheduled in Buffer?" matches Buffer. **Try a post early**: if Buffer does not return channel names, every post is refused.
- [ ] Queue a post: the sheet shows channel, time and exact words. CANCEL posts nothing; SEND IT queues it.
- [ ] A very long post: the words scroll, the buttons stay put.
- [ ] Switch Buffer off: he cannot see it.
- [ ] Remove Open Citadel inside Buffer, then ask: the card offers CONNECT AGAIN.
- [ ] Disconnect: Buffer no longer lists Open Citadel.
- [ ] Offline: "Could not load", and TRY AGAIN works once online.
- [ ] Delete a throwaway account that had Buffer connected: Buffer no longer lists it.
