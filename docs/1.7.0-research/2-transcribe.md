# Transcripts: Scribe v2 vs Cohere Transcribe 2

Researched 2026-12-10. Exact slug: **`cohere/transcribe-2`** (canonical `cohere/transcribe-2-20261207`, added to OpenRouter on 2026-12-08). There is also `cohere/transcribe-2-nano`. Source: `https://openrouter.ai/api/v1/models?output_modalities=all`.

## 1. Verdict

**Don't switch.** It cannot be a drop-in replacement. Cohere's accuracy is believable (section 4), but it lacks four things the feature is built on: **speaker diarization, key terms, zero data retention, and whole-episode input.** The hosted API has a 25 MB upload cap, accepts files only, and does not take m4a/aac. It also covers 14 languages, against 90+ for Scribe. Each gap has a workaround, but together they are a new audio pipeline plus a self-hosted diarizer, to save **$0.13 per hour of audio**. Look again if OpenRouter starts listing `diarize` for Cohere. If cost is the real pressure, see the note on Nemotron in section 4.

## 2. What the feature depends on, and the capability table

The requirements come from the code.

| Requirement (where it is used) | Scribe v2 | Cohere Transcribe 2 |
|---|---|---|
| **Remote URL, provider downloads it** (`input_audio.url`, `server/src/transcribe-upstream.ts` header, privacy promise in `PRIVACY-UPDATE.md:103`, consent copy `src/features/podcasts/components/episode-transcript-sheets.tsx:19`) | Yes. ElevenLabs `source_url` has no size limit [EL docs](https://elevenlabs.io/docs/api-reference/speech-to-text/convert). Works in production today | **Unconfirmed / unlikely.** Cohere's own API takes only a multipart `file` [Cohere ref](https://docs.cohere.com/reference/create-audio-transcription). OpenRouter says URL input works "only on some providers" [OR STT guide](https://openrouter.ai/docs/guides/overview/multimodal/stt.md) |
| **Up to 4 h in one request** (`MAX_TRANSCRIBE_SECONDS`, `packages/samwell-shared/src/transcripts.ts`) | Files up to 5 GB [EL docs](https://elevenlabs.io/docs/api-reference/speech-to-text/convert) | **No: 25 MB per request** [Cohere docs](https://docs.cohere.com/docs/transcribe). A 1 h episode at 128 kbps is about 58 MB. OpenRouter rejects base64 over 25 MB for non-OpenAI/Groq providers [OR STT guide](https://openrouter.ai/docs/guides/overview/multimodal/stt.md) |
| **Formats mp3, m4a, aac, ogg, wav, flac, webm** (`FORMATS`, `transcribe-upstream.ts`) | Any audio/video | **FLAC, MP3, MPEG, MPGA, OGG, WAV only** [Cohere docs](https://docs.cohere.com/docs/transcribe). No m4a/aac |
| **Speaker diarization** (`words[].speaker`, `server/src/transcript-shape.ts`. Speaker turns in `src/features/podcasts/utils/transcript-lines.ts:145-171`. Naming in `server/src/speaker-names.ts`) | Yes, up to 32 speakers. `supports_diarization: true` | **No.** `supports_diarization: false` [OR endpoints](https://openrouter.ai/api/v1/models/cohere/transcribe-2/endpoints). "No speaker diarization" [model card](https://huggingface.co/CohereLabs/cohere-transcribe-2.0) |
| **Word-level timestamps** (`words` offsets, `mergeTimedText` in `transcripts.ts:204`. Line lighting in `transcript-lines.ts:126`) | Yes | **Yes.** `timestamp_granularities: word, segment` [OR caps](https://openrouter.ai/api/v1/audio/transcriptions/models/cohere/transcribe-2). Native timing at 10 ms (80 ms when served by vLLM), validated only on en/fr/nl [card](https://huggingface.co/CohereLabs/cohere-transcribe-2.0) |
| **Key terms**, up to 50 (`keytermsFrom`, `transcribe-upstream.ts`) | Yes, up to 1000 terms, 50 chars each, **+20% surcharge** on ElevenLabs direct [EL docs](https://elevenlabs.io/docs/api-reference/speech-to-text/convert) | **No.** `keyterms` is absent from [OR caps](https://openrouter.ai/api/v1/audio/transcriptions/models/cohere/transcribe-2). "Custom vocabulary lists are not supported" [card](https://huggingface.co/CohereLabs/cohere-transcribe-2.0) |
| **Language detection and returned** (`doc.language`, `transcript-shape.ts`) | 90+ languages, returns code and probability | 14 languages. Auto-detect, but "does not return the predicted language label" [card](https://huggingface.co/CohereLabs/cohere-transcribe-2.0) |
| **ZDR** (`provider: { zdr: true }`, `PROVIDER_PREFERENCES`) | On the list [ZDR](https://openrouter.ai/api/v1/endpoints/zdr) | **Not on the ZDR list.** The request would 404 unless `TRANSCRIBE_ALLOW_RETENTION=1` is set |
| **`usage.cost` / `usage.seconds`** (`server/src/transcribe-worker.ts:110-112`) | Yes | Yes, on every STT model [OR llms.txt](https://openrouter.ai/cohere/transcribe-2/llms.txt) |
| **verbose_json** (`ScribeReply`) | Yes | Yes [OR caps](https://openrouter.ai/api/v1/audio/transcriptions/models/cohere/transcribe-2) |
| **Finishes inside the 20 min timeout** (`TRANSCRIBE_TIMEOUT_MS`) | Yes for files tested so far | Very fast (4,310× real time on an H100 [card](https://huggingface.co/CohereLabs/cohere-transcribe-2.0)). OpenRouter warns of a 60 s upstream timeout per request [OR STT guide](https://openrouter.ai/docs/guides/overview/multimodal/stt.md) |

## 3. Cost

Prices are from the live models API: Scribe v2 is $61.11 per million seconds, Transcribe 2 is $25 per million seconds, and Nano is $8.33 per million seconds. Scribe v2's $3.67 per 1,000 minutes is confirmed by [Artificial Analysis](https://artificialanalysis.ai/speech-to-text/non-streaming).

| Episode | Scribe v2 | Transcribe 2 | Nano |
|---|---|---|---|
| per hour | $0.220 | $0.090 | $0.030 |
| 1 h | $0.22 | $0.09 | $0.03 |
| 2 h | $0.44 | $0.18 | $0.06 |
| 4 h (cap) | $0.88 | $0.36 | $0.12 |

Transcribe 2 is **59% cheaper**, which saves $0.13 an hour. Even at the daily cap (`DAILY_TRANSCRIBE_SECONDS`, 10 h) that is $1.30 per account per day. The workarounds below would eat part of this: Hetzner CPU for chunking and diarization, and more upstream requests.

## 4. Quality

- Cohere's own tables are mostly its own runs. On the Open ASR 7-set English average, Transcribe 2 scores 4.39% WER against **Scribe v3's** 5.38%. On AMI meetings (multi-speaker) it is 6.52% against 9.29%. Long-form across 6 sets is 7.77%, with no Scribe figure given. Scribe v2 is not in Cohere's tables [card](https://huggingface.co/CohereLabs/cohere-transcribe-2.0).
- Artificial Analysis rates Scribe v2 at 2.18% AA-WER. It has **not yet scored Transcribe 2**; only Cohere's older 03-2026 model is there, at 4.57% [AA](https://artificialanalysis.ai/speech-to-text/non-streaming). There is no independent long-form podcast comparison yet, since the model is three days old.
- Without key terms, guest and brand names are where it is most likely to do worse. A podcast reader notices those first.
- Side note: `nvidia/nemotron-3.5-transcribe` costs $0.06/h and has diarize, keyterms and ZDR on OpenRouter. However, it handles only "recordings of up to one hour", and it scores 6.13 against Cohere's 4.97 on Open ASR [OR models](https://openrouter.ai/api/v1/audio/transcriptions/models), [card](https://huggingface.co/CohereLabs/cohere-transcribe-2.0).

## 5. Gaps and workarounds

1. **Diarization.** Options:
   - Run [pyannote community-1](https://huggingface.co/pyannote/speaker-diarization-community-1) on the server and give each word the speaker whose turn covers its timestamp. This adds Python and torch to a Node server, runs slowly on CPU for a 2 h episode, and needs a GPU or a paid hosted diarizer to be quick.
   - Ask Samwell to guess turns from the text alone. This is unreliable.
   - Ship without speakers. `speaker` is nullable (`TranscriptSegmentSchema`), so nothing crashes, but turns, names, and the "Every line is marked with its speaker" promise (`episode-transcript-sheets.tsx:17`) all go away.
2. **25 MB / upload only / no m4a.** The server would decode, cut and re-encode the audio, for example 64 kbps mono MP3 in pieces of 40 minutes or less, cut at silences. It would then post each piece as base64, offset each piece's word times, and add up the `usage.cost` values. This **breaks the "server never fetches, holds or cuts audio" design** (`transcribe-upstream.ts:5-7`) and the privacy text (`PRIVACY-UPDATE.md:103-107`, which says the address is sent, "not the audio"). It is not a leap, though: `server/src/audio-align/decode.ts` already streams every episode through ffmpeg for the fingerprint, so the chunker could share that stream. The extra complexity is a chunk loop, partial failures and retries, chunk-boundary words, and progress (`estimateProgress`) across chunks.
3. **Key terms.** No workaround at the model level. Samwell could correct names after the fact from the show notes, but that is another LLM pass that can rewrite words.
4. **ZDR.** Send with `TRANSCRIBE_ALLOW_RETENTION=1`, as the comment in `transcribe-upstream.ts` already allows. If chunks are uploaded, audio bytes would then sit with a non-ZDR provider. Cohere's terms: [cohere.com/saas-agreement](https://cohere.com/saas-agreement).
5. **Languages.** Fall back to Scribe for languages outside Cohere's 14. That needs the feed's `<language>` added to `TranscribeRequestSchema`, and it means keeping two models rather than one, which the `TRANSCRIPTION_MODEL` comment says to avoid.

## 6. Files that would change

- `packages/samwell-shared/src/transcripts.ts`: model id, label, maker and price. The `source: 'scribe'` naming. Possibly a feed language field in the request.
- `server/src/transcribe-upstream.ts`: drop `provider.options.elevenlabs`, diarize, keyterms and the keyterm retry. Handle the ZDR flag. Accept only the allowed formats. Add base64 chunk posting.
- `server/src/transcript-shape.ts`: a neutral reply type, merging chunk offsets, speakerless shaping, and a null `language`.
- `server/src/transcribe-worker.ts`: the chunk loop, summing costs, a diarization step, and skipping naming when there are no speakers.
- `server/src/audio-align/decode.ts`, `safe-fetch.ts` (and a new `audio-chunk.ts`): split the existing ffmpeg stream into encoded chunks.
- `server/src/transcribe-jobs.ts`: progress estimate across chunks.
- `server/src/transcribe.ts`: route by language. Change the 413 limit if chunking changes it.
- `server/src/speaker-names.ts`: no-op, or rework, when there are no diarized speakers.
- `src/features/podcasts/components/episode-transcript-sheets.tsx`: the consent copy names ElevenLabs, says the provider fetches the audio, and promises speakers.
- `PRIVACY-UPDATE.md`: the processor list and the "not the audio" sentence.
- `src/db/schema.ts:729`: the comment and the `'scribe'` source value.
- `server/src/__tests__/transcribe-upstream.test.ts`, `transcript-shape.test.ts`, `transcribe-route.test.ts`.

## 7. Suggested spike (about half a day, under $1)

A throwaway script in the scratchpad, using the server's OpenRouter key with the owner's go-ahead. Nothing in the repo is touched.

1. **Probe the blockers first.** Post `cohere/transcribe-2` with `input_audio.url` pointing at a real 1 h MP3 (about 58 MB), once with `zdr: true` and once without. Expected: a 404 with ZDR. Without ZDR, a 400 or 413, or the URL being accepted, which is the one result that would change this verdict. Then try an m4a URL. Also try top-level `diarize: true`, expecting a 400.
2. **Response shape.** Post one 10-minute MP3 piece as base64 with `verbose_json` and `["word","segment"]`. Check `words[].start/end`, `language` and `usage.cost` against `ScribeReply`.
3. **Quality on three real episodes:** a solo show, a 1 h two-person interview, and a 2 h panel, chunked by ffmpeg. Hand-correct one 10-minute stretch of each and compare WER and proper-name errors against Scribe's existing transcript of the same copy. Also measure the median gap between word starts from Scribe and Cohere, which decides whether line lighting and `time-map.ts` alignment still hold.
4. Decide using the numbers from step 1. If URL input and diarization are both still missing, stop.
