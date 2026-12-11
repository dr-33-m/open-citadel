# 3. Attachments in chat (image, PDF, audio): research

## Recommendation

**Only images go to the model as media. PDFs and audio become text on our server before the turn goes out.**

| Kind | Path | Why |
|---|---|---|
| Image | Downscale on the device, then send a TanStack `ImagePart` as a base64 JPEG. Steer the router to plan models with the `vision` capability. | TanStack and OpenRouter both handle images natively, and the inference is covered by ZDR. |
| PDF | Upload it to a new `POST /attachments/pdf` route. The server pulls out the text (`unpdf` 3.0.0), checks the limits and returns the text. The text goes in the message. | TanStack's Chat Completions adapter **throws** on an inline PDF. OpenRouter's parser plugins are **not covered by ZDR**, and when the routed model cannot read files natively OpenRouter falls back to paid Mistral OCR. Plain text works on any model the router picks, on local Gemma, and in compaction. |
| Audio | Upload it to `POST /attachments/audio`. The server transcribes it with ElevenLabs Scribe v2 (already wired up in `transcribe-upstream.ts`, and its endpoint is ZDR), and the transcript goes in the message. | TanStack hardcodes `format: "mp3"` for audio. Few ZDR models take audio and use tools (24, mostly Gemini), and the router does not document audio-aware picking. |

The attachment bytes stay on the phone. The words of the message stay in `chat_messages.content`, so the journal, titles and search never see a PDF's text. Attachments get a table of their own.

## Decisions for the owner

1. **Should a PDF be read as text?** (Recommended.) The other option is sending the PDF itself, which reads scans and figures but needs a model that can read files, and OCR is outside ZDR. With text, a scanned PDF is refused with a toast.
2. **Should audio be transcribed?** (Recommended.) That loses tone and music. A related choice: **record in the app**, which needs the microphone permission and a native build, or **pick audio files only** (v1 suggestion: pick files only).
3. **The limits.** Proposed: photos 4 per message, each downscaled to a 1568 px long edge. PDFs 10 MB and 20 pages, with the text capped at about 30k tokens. Audio 5 minutes and 10 MB.
4. **Local Samwell.** Gemma 4 E2B cannot take images in this runtime, so photos would be unavailable on the device. Should PDFs and audio (online, through the server) be allowed for readers on local Samwell?
5. **Images in history.** Proposed: images are re-sent only for the 2 most recent user turns that carry one. Older ones become a one-line stand-in.
6. **Who pays for transcription.** Proposed: the reader's credits, at the `usage.cost` OpenRouter reports.

## 1. How TanStack AI 0.40 represents and sends them

**Types** (`node_modules/@tanstack/ai/dist/esm/types.d.ts:126-222`):
```ts
export type Modality = 'text' | 'image' | 'audio' | 'video' | 'document';
export interface ContentPartDataSource { type: 'data'; value: string; mimeType: string }
export interface ImagePart<M = unknown>    { type: 'image';    source: ContentPartSource; metadata?: M }
export interface AudioPart<M = unknown>    { type: 'audio';    source: ContentPartSource; metadata?: M }
export interface DocumentPart<M = unknown> { type: 'document'; source: ContentPartSource; metadata?: M }
```
The OpenRouter image metadata is `{ detail?: 'auto'|'low'|'high' }` (`ai-openrouter/dist/esm/message-types.d.ts`).

**Client.** `ChatClient.sendMessage(content: string | MultimodalContent)`, where `MultimodalContent = { content: string | Array<ContentPart>; id?: string }` (`ai-client/dist/esm/types.d.ts:90`, `chat-client.d.ts:152`). On the wire, `collectUserContent` (`ai/dist/esm/utilities/ag-ui-wire.js:63`) turns a user message into `[{type:'text', text}, {type:'image', source}, ...]`. Our `cloud-chat.ts:1529` calls `client.sendMessage(content)` with a string today. It needs the array form, and `toUIMessage` (`cloud-chat.ts:536`) has to rebuild those parts from history.

**Server.** `chat()` passes the parts through (`ai/dist/esm/activities/chat/messages.js:77`). `openRouterText` then calls `convertContentPart` (`ai-openrouter/dist/esm/adapters/text.js:899`):
```js
case "image": ... return { type: "image_url", imageUrl: { url /* data:...;base64 */, detail: meta?.detail || "auto" } };
case "audio": if (url) return { type: "text", text: `[Audio: ${url}]` };
              return { type: "input_audio", inputAudio: { data, format: "mp3" } };   // hardcoded
case "document": if (part.source.type === "data") throw new Error(
  "... chat-completions does not support inline (data) document content parts. Use the Responses adapter (openRouterResponsesText) ...");
  return { type: "text", text: `[Document: ${url}]` };
```
`openRouterResponsesText` maps a document to `input_file` with `fileData` (no filename), and audio to `input_audio`, again as mp3 only (`adapters/responses-text.js:1257`). If we ever send PDFs natively, subclass `OpenRouterTextAdapter` and override `convertContentPart` (the error message invites this) to emit the SDK's `{type:'file', file:{filename, fileData}}` (`@openrouter/sdk/esm/models/chatcontentfile.d.ts`). Don't move the whole route onto the Responses adapter. `plugins` already passes through `modelOptions` (`text/text-provider-options.d.ts:31`).

## 2. OpenRouter per modality, and ZDR

- **Images.** These go in an `image_url` part holding a URL or a base64 data URL ([multimodal/image-understanding](https://openrouter.ai/docs/guides/overview/multimodal/image-understanding): "Each image is an `input_image` content part whose `image_url` can either be a URL or a base64-encoded data URL"). It is inference, so `provider: { zdr: true }` covers it.
- **PDFs** ([multimodal/pdfs](https://openrouter.ai/docs/guides/overview/multimodal/pdfs)). Chat Completions takes "a `file` content part". The engines are "`mistral-ocr` ... (\$2 per 1,000 pages)", "`cloudflare-ai` ... (Free)" and "`native`: Only available for models that support file input natively (charged as input tokens)". `pdf-text` "is deprecated and automatically redirected to `cloudflare-ai`", and the installed SDK agrees (`pdfparserengine.d.ts`). The default: "first to the model's native file processing ..., and if that's not available, we will use the `mistral-ocr` engine". On **ZDR**, [plugins](https://openrouter.ai/docs/guides/features/plugins) says: "ZDR enforcement filters the model inference endpoint, not plugin backends". [zdr](https://openrouter.ai/docs/guides/features/zdr) says: "It does not apply to plugins ... These may be operated by third-party services with their own data retention policies." **So `native` is ZDR, and both `cloudflare-ai` and `mistral-ocr` are not.**
- **Audio** ([multimodal/audio](https://openrouter.ai/docs/guides/overview/multimodal/audio)): "Audio files must be base64-encoded - direct URLs are not supported." On formats: "Chat Completions ... accepts any format string the provider supports", while Responses takes only `wav` and `mp3`. Speech-to-text ([multimodal/stt](https://openrouter.ai/docs/guides/overview/multimodal/stt)) takes `input_audio.data` as "Base64-encoded audio data (raw bytes, not a data URI)" and `provider.zdr`. In the ZDR endpoint list the sibling agent fetched (`scratchpad/research/dl/zdr.json`), `elevenlabs/scribe-v2` and `openai/whisper-large-v3` are present, and `openai/whisper-1` and `cohere/transcribe-2` are not.

## 3. Limits, enforcement, metering

**Images: a 1568 px long edge, JPEG quality 0.8 (about 300 to 600 KB), 4 per message.** Claude's vision page says the standard tier caps at "1,568 px | 1,568" tokens, and the 4.7+ tier caps at 2,576 px. An image costs "⌈width / 28⌉ × ⌈height / 28⌉" tokens, and per-image limits are 10 MB on the API and 5 MB on Bedrock ([vision](https://platform.claude.com/docs/en/build-with-claude/vision)). Gemini charges "258 tokens if both dimensions <= 384 pixels" and otherwise tiles at 768 px, with total inline requests capped at 20 MB ([image understanding](https://aistudio.google.com/docs/image-understanding)). At 1568 px a photo costs about 1.5k to 2.4k tokens on any vision model. The server refuses any image over 1.5 MB decoded, and anything other than jpeg, png or webp.

**PDFs: 10 MB, 20 pages, text capped at about 30k estimated tokens.** At the server's 3.2 characters per token (`compaction.ts:147`), a page of prose (about 3,500 characters) is roughly 1.1k tokens, so 20 pages comes to about 22k. `ABSOLUTE_COMPACTION_CEILING = 60_000` (`index.ts:1443`): a 20-page PDF fills about a third of that and leaves room for the conversation. At 50 pages it would compact on the first turn. A 20-page text PDF is usually under 2 MB, so 10 MB leaves room for embedded images. Count pages before extracting, and refuse anything past the page limit or with no text layer.

**Audio: 5 minutes, 10 MB.** AAC voice at 64 kbps runs about 0.5 MB a minute. Five minutes of speech is about 750 words, roughly 1k tokens. Transcription bills the `usage.cost` from Scribe's reply.

**Enforcement.** The device checks first, against one `ATTACHMENT_LIMITS` in `samwell-shared` (pure, tested), and a refusal is a toast with a `key`. The server checks again:
- Hono 4.12.28 has `hono/body-limit`: 8 MB on `/chat/http`, 12 MB on `/attachments/*`. Upload as binary or multipart, not base64. There is **no body limit today**.
- `/chat/http` validates the newest user message (4 images at most, 8 in the whole request, sizes and MIME types) and refuses `document` and `audio` parts outright.
- An account-keyed limiter on the attachment routes (`createRateLimiter`, `rate-limit.ts`).

**Metering bug to fix first.** `contentText` (`compaction.ts:88-104`) does `JSON.stringify(part)` on any part without text. A 400 KB image (about 533k base64 characters) would be estimated at about 167k tokens, which trips compaction and makes the credit reservation (`index.ts:1116`) refuse the turn. The fix:
- a per-modality estimate (an image counts as a flat 2,500 tokens), with the shared constant in `samwell-shared`;
- `compaction-summary.ts` writes `[photo]` instead of the bytes;
- the settle step already charges the usage OpenRouter actually reports.

The app's own `src/services/context-budget.ts` needs the same estimate.

**History cost.** The whole history is re-sent on every request, including every tool continuation (the O(n²) note at `index.ts` ~1360). That is why images ride along only in the recent window.

## 4. Device libraries (Expo SDK 57.0.18)

- **Present:** `expo-document-picker` 57.0.1 (PDF and audio picking), `expo-file-system` 57.0.6, `expo-audio` 57.0.5 and `expo-image`.
- **Missing:** `expo-image-picker` (57.0.22 on npm) and `expo-image-manipulator` (57.0.23).
- **Microphone:** `app.json` sets `"microphonePermission": false, "recordAudioAndroid": false` on `expo-audio`, so recording would mean flipping those.

New native modules and permissions mean **a store build, not an OTA update**. Install with `pnpm exec expo install`.

**Local mode.** The `GEMMA4_E2B` exports in `react-native-executorch` 0.10.4 declare no `modalities`. Only `LFM2_5_VL_*` declares `['image']` (`node_modules/react-native-executorch/src/models.ts:1528,1773`). That runtime does ship `useSpeechToText` (Whisper tiny), which could transcribe on the device later.

## 5. Making sure the routed model can read it

- **PDFs and audio** arrive as text, so any model works and the router needs no hint.
- **Images.** The catalogue already derives `vision` from OpenRouter's `input_modalities` (`server/src/model-context.ts:288`). When the request holds any image part, pass the router `allowed_models` = plan models with `vision` and `tools`, and filter the `models` fallback chain (`pickFallbackModels`) the same way. The Auto Router narrows its pool by "model capabilities" and rates "whether it needs vision" (`scratchpad/research/web/auto-router.md:69-70`), but the explicit list is the guarantee. If nothing is left, refuse with a toast. Under a fixed model (the fallback if the router slips), hide the Photo tile when the chosen model lacks `vision`.

## 6. UX shape (design comes later)

- **Entry.** New tiles in the toolbox's Reading tab (Photo, PDF, Audio), from the same `ATTACHMENT_TOOLS` table in `use-chat-toolbox.ts`. Book, post and episode are *chat-level* and fixed after the first message (`attachment-tools.ts`). Files are *per message* and always pickable, so the table gets a `scope: 'chat' | 'message'` and `attachmentTool` decides by it. That keeps one entry point and one table of kinds: widen `ATTACHMENT_KINDS` beyond `BookKind`.
- **Composer.** A row of chips above the input: thumbnail or glyph, name, a figure ("12 pages", "0:48"), and a remove control. Extraction progress shows inside the chip. Send is allowed with files and no text.
- **Bubble.** A compact attachment row above the reader's words. Tapping a photo opens it.

## 7. File outline

**Shared (`packages/samwell-shared/src/attachments.ts`).** `ATTACHMENT_LIMITS`, the kinds, the token estimate per kind, the text wrapper (`<attachment kind="pdf" name="…" pages="12">…</attachment>`) and the stand-in line.

**Server**
- New `attachments.ts` (routes), `attachments-pdf.ts` (unpdf, page and token caps) and `attachments-audio.ts`. Generalise `transcriptionBody` and `requestOnce` in `transcribe-upstream.ts` to take `data` as well as `url`, and record a usage event per call.
- `index.ts`: `bodyLimit`, an `validateAttachments(rawMessages)` step, vision steering, and the estimate.
- `compaction.ts` and `compaction-summary.ts`: modality-aware text and estimate.

**App**
- `package.json` and `app.json`: the two new libraries and the permissions.
- `src/db/schema.ts`: a new `chat_attachments` table with id, message_id, session_id, kind, name, mime, bytes, width, height, pages, duration, local_path, text and tokens. Files live under `documentDirectory/chat-attachments/<session>/` and are deleted with the session.
- `src/services/chat-attachments.ts`: downscale, store and upload for extraction.
- `src/features/chat/hooks/use-file-attachments.ts` and `utils/attachment-limits.ts`.
- `components/attachment-chips.tsx` and `message-attachments.tsx` (used by `components/chat/chat-bubble.tsx`).
- `stores/samwell-session.ts`: `pendingFiles` next to `draft`.
- `use-samwell-composer.ts`, `use-chat-sessions.ts`, `stores/chat.ts` and `cloud-chat.ts` (`attachments` option, array `sendMessage`, the history window in `toUIMessage`).
- The device path in `chat.ts` inlines text attachments only.

**Overlap with item 1 (router).**
- Both items edit the `chat()` call's `modelOptions` and plugins, the fallback list and the compaction window. Agree one `allowedModelsFor(request)` helper.
- The installed `@openrouter/sdk` 0.13.20 `AutoRouterPlugin` type has `allowedModels`, `costQualityTradeoff` and `enabled`, but not `excludedModels` or `costTier`, which the docs now show. Expect a cast.

**Overlap with item 4 (MCP).**
- MCP tools can return images. `uiMessagesToWire` stringifies a tool result that is not a string (`ag-ui-wire.js:44`), so base64 would arrive as text.
- MCP results therefore need the same estimate, stand-in and size cap. Build them once in `samwell-shared`.
