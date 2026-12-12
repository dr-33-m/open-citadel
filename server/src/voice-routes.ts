/**
 * Managing the voice catalogue, and serving its samples.
 *
 * The admin half mirrors `/admin/models`: an id goes in, everything
 * OpenRouter publishes (the price, the voice list, the length limit) is pulled
 * from OpenRouter, and an id it does not know is refused before it can reach
 * a reader. A voice added here is on every plan.
 *
 * The other half is the samples: free, unmetered and unauthenticated, because
 * trying a voice must never cost anything, and capped per caller like the
 * other open routes.
 */
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { listedVoices, SPEECH_FORMATS, type SpeechFormat } from 'samwell-shared';
import { z } from 'zod';

import { parseByteRange } from './byte-range.js';
import { requireAdminKey } from './http-helpers.js';
import { rateLimit } from './rate-limit.js';
import { voiceCatalog } from './voice-catalog.js';
import { voiceApiKey } from './voice-key.js';
import { fetchOpenRouterVoiceModel, toVoiceModel, type VoiceModelInput } from './voice-metadata.js';
import { generateSamples, readSample, type SampleRun } from './voice-samples.js';

const VoiceFieldsSchema = z.object({
  label: z.string().min(1).max(80).optional(),
  maker: z.string().min(1).max(40).optional(),
  description: z.string().min(1).max(200).optional(),
  defaultVoice: z.string().min(1).max(100).optional(),
  speedSupported: z.boolean().optional(),
  /** What the maker answers in. PCM is added if left out; MP3 only once heard to work. */
  formats: z.array(z.enum(SPEECH_FORMATS as unknown as [SpeechFormat, ...SpeechFormat[]])).optional(),
});

const AddVoiceSchema = VoiceFieldsSchema.extend({ id: z.string().min(1) });

async function pullVoiceModel(id: string, input: VoiceModelInput) {
  const fetched = await fetchOpenRouterVoiceModel(id);
  if (fetched.kind === 'unknown_id') {
    throw new HTTPException(400, { message: `OpenRouter has no model with id '${id}'.` });
  }
  if (fetched.kind === 'unreachable') {
    throw new HTTPException(502, { message: 'Could not reach OpenRouter to verify the voice model.' });
  }
  const model = toVoiceModel(fetched.entry, input);
  if (!model) {
    // Fish Audio's shape: no fixed voices, a voice is made from a recording.
    throw new HTTPException(400, {
      message: `'${id}' lists no fixed voices, so there is nothing for a reader to choose.`,
    });
  }
  return model;
}

export const voiceAdminRoutes = new Hono();

voiceAdminRoutes.get('/', async (c) => {
  requireAdminKey(c);
  return c.json({ voices: await voiceCatalog.list() });
});

voiceAdminRoutes.post('/', async (c) => {
  requireAdminKey(c);
  const parsed = AddVoiceSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new HTTPException(400, { message: parsed.error.message });

  const { id, ...input } = parsed.data;
  const model = await pullVoiceModel(id, input);
  // Idempotent, like `/admin/models`: adding an existing id re-pulls it.
  if (await voiceCatalog.find(model.id)) await voiceCatalog.update(model);
  else await voiceCatalog.insert(model);
  return c.json({ voices: await voiceCatalog.list() });
});

/*
 * Samples, before the `:id` routes so the path is not read as a model id.
 *
 * A run is a few hundred short reads one after another, minutes in all, which
 * is longer than the proxy in front of this server holds a request open. So
 * the POST starts it in the background and answers at once, and the GET says
 * how far it has got. One run at a time; a second POST while one is going
 * just reports on it.
 */
let sampleRun: { running: boolean; startedAt: string; result: SampleRun | null; error: string | null } | null =
  null;

voiceAdminRoutes.post('/samples', async (c) => {
  requireAdminKey(c);
  const apiKey = voiceApiKey();
  if (!apiKey) {
    throw new HTTPException(500, { message: 'No OpenRouter key is configured for voices on the server.' });
  }
  if (sampleRun?.running) return c.json(sampleRun, 202);

  const run: NonNullable<typeof sampleRun> = {
    running: true,
    startedAt: new Date().toISOString(),
    result: null,
    error: null,
  };
  sampleRun = run;
  void generateSamples({
    models: await voiceCatalog.list(),
    apiKey,
    force: c.req.query('force') === '1',
    voicesFor: listedVoices,
  })
    .then((result) => {
      run.result = result;
    })
    .catch((error) => {
      run.error = error instanceof Error ? error.message : String(error);
    })
    .finally(() => {
      run.running = false;
    });
  return c.json(run, 202);
});

voiceAdminRoutes.get('/samples', async (c) => {
  requireAdminKey(c);
  return c.json(sampleRun ?? { running: false, startedAt: null, result: null, error: null });
});

/**
 * Re-pull a stored voice model, keeping anything the body does not name: a
 * refresh of the facts must never quietly switch its speed or its MP3 back off.
 */
voiceAdminRoutes.patch('/:id{.+}', async (c) => {
  requireAdminKey(c);
  const id = c.req.param('id');
  const existing = await voiceCatalog.find(id);
  if (!existing) throw new HTTPException(404, { message: `Voice model '${id}' is not in the catalogue.` });

  const parsed = VoiceFieldsSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) throw new HTTPException(400, { message: parsed.error.message });

  const model = await pullVoiceModel(id, {
    label: parsed.data.label ?? existing.label,
    maker: parsed.data.maker ?? existing.maker,
    description: parsed.data.description ?? existing.description,
    defaultVoice: parsed.data.defaultVoice ?? existing.defaultVoice,
    speedSupported: parsed.data.speedSupported ?? existing.speedSupported,
    formats: parsed.data.formats ?? existing.formats,
  });
  await voiceCatalog.update(model);
  return c.json({ voices: await voiceCatalog.list() });
});

voiceAdminRoutes.delete('/:id{.+}', async (c) => {
  requireAdminKey(c);
  const id = c.req.param('id');
  if (!(await voiceCatalog.remove(id))) {
    throw new HTTPException(404, { message: `Voice model '${id}' is not in the catalogue.` });
  }
  return c.json({ voices: await voiceCatalog.list() });
});

export const voiceSampleRoutes = new Hono();

voiceSampleRoutes.use('/samples/*', rateLimit({ limit: 120, windowMs: 60_000 }));

/**
 * `GET /tts/samples/<model id>/<voice>`. The model id carries a slash. The
 * clip is MP3 or WAV, whichever was made, and the content type says which;
 * an extension on the URL is ignored, so builds that ask for `<voice>.mp3`
 * still get a WAV clip.
 *
 * A `Range` request gets that slice as a 206: iOS will not play a WAV clip
 * otherwise. See `parseByteRange`.
 */
voiceSampleRoutes.get('/samples/:path{.+}', async (c) => {
  const path = c.req.param('path');
  const split = path.lastIndexOf('/');
  const modelId = path.slice(0, split);
  const voice = path.slice(split + 1).replace(/\.(mp3|wav)$/, '');
  const model = split > 0 ? await voiceCatalog.find(modelId) : null;
  const sample = model ? await readSample(model, voice) : null;
  if (!sample) return c.json({ error: 'no_sample' }, 404);
  const size = sample.audio.byteLength;
  const headers: Record<string, string> = {
    'Content-Type': sample.contentType,
    'Accept-Ranges': 'bytes',
    // A voice's sample never changes once made; a re-made one is asked for
    // again only by a reinstall, which is rare enough to accept.
    'Cache-Control': 'public, max-age=2592000',
  };
  const range = parseByteRange(c.req.header('Range'), size);
  if (range === 'unsatisfiable') {
    return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } });
  }
  if (range) {
    return new Response(sample.audio.slice(range.start, range.end + 1), {
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${range.start}-${range.end}/${size}` },
    });
  }
  return new Response(sample.audio, { headers });
});
