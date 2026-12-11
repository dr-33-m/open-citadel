import 'dotenv/config';

import { serve } from '@hono/node-server';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { logger } from 'hono/logger';
import { PLAN_ORDER, modelsForPlan, type CloudModelOption, type PlanId } from 'samwell-shared';
import { z } from 'zod';

import { accountRoutes } from './account-routes.js';
import { APP_HEADERS, appGate, appGateRoutes, gateConfigFromEnv } from './app-gate.js';
import { guestRoutes } from './guest-routes.js';
import { managementConfigured } from './logto-management.js';
import { chatRoutes } from './chat/route.js';
import { chatTitleRoutes } from './chat-title.js';
import { availableConnectors } from './connectors/config.js';
import { connectorRoutes, redactSignInQuery } from './connectors/routes.js';
import { gutenbergRoutes } from './gutenberg.js';
import { gutenbergCatalogRoutes } from './gutenberg-catalog.js';
import { journalRoutes } from './journal.js';
import { onboardingRoutes } from './onboarding.js';
import { billingRoutes, insiderAdminRoutes } from './billing-routes.js';
import { billingWebhookRoutes } from './billing-webhook.js';
import { fetchOpenRouterModel, startModelContextRefresh } from './model-context.js';
import { publisherRoutes } from './publisher-routes.js';
import { tagsRoutes } from './tags.js';
import { takeawayRoutes } from './takeaway.js';
import {
  deleteCloudModel,
  getDefaultModelId,
  getOnboardingModelId,
  initDb,
  insertCloudModel,
  listCloudModels,
  setDefaultModelToFront,
  updateCloudModel,
} from './db.js';
import { sweepInsiderRegrants, sweepStaleReservations } from './billing.js';
import { requireAdminKey } from './http-helpers.js';
import { ttsRoutes } from './tts-production.js';
import { transcribeRoutes, transcribeWorker } from './transcribe-production.js';
import { voiceCatalog } from './voice-catalog.js';
import { startVoiceMetadataRefresh } from './voice-metadata.js';
import { voiceAdminRoutes, voiceSampleRoutes } from './voice-routes.js';

await initDb();
// The voice catalogue seeds an empty table the way `initDb` seeds the chat one.
await voiceCatalog.ensureSchema();

// Background, and deliberately not awaited: the first refresh must not hold
// up the server accepting requests, and every model already has a usable
// floor to fall back on until it lands.
startModelContextRefresh();
// Voice prices and voice lists, on the same rhythm and as soft about failure.
startVoiceMetadataRefresh();

/*
 * Two janitors for the credit ledger, on timers because the work must happen
 * even when no request arrives to trigger it, and it must never sit in front
 * of a reply.
 *
 * The reservation sweep exists for the crash a stream's `finally` cannot
 * cover - the process died mid-turn and the hold is still on the balance.
 * Quarterly of the staleness window is often enough; the window itself is
 * deliberately much longer than any legitimate turn.
 *
 * The insider regrant is a subscription renewal with no store behind it, so
 * a timer plays the webhook's part. Hourly, against terms measured in weeks.
 */
const reservationSweeper = setInterval(() => {
  sweepStaleReservations().catch((error) => {
    console.error('[Samwell Cloud] Reservation sweep failed:', error);
  });
}, 5 * 60_000);
reservationSweeper.unref?.();

/*
 * Transcription jobs a deploy interrupted are picked up again, and the
 * transcripts nobody collected in a day are released uncharged. Not awaited,
 * for the reason the refreshes above are not.
 */
transcribeWorker.resume().catch((error) => {
  console.error('[Transcribe] Resuming unfinished jobs failed:', error);
});
const transcribeSweeper = setInterval(() => {
  transcribeWorker.sweep().catch((error) => {
    console.error('[Transcribe] Sweep failed:', error);
  });
}, 10 * 60_000);
transcribeSweeper.unref?.();

const insiderRegrantSweeper = setInterval(() => {
  sweepInsiderRegrants().catch((error) => {
    console.error('[Samwell Cloud] Insider regrant sweep failed:', error);
  });
}, 60 * 60_000);
insiderRegrantSweeper.unref?.();

const app = new Hono();

app.use('*', logger((line, ...rest) => console.log(redactSignInQuery(line), ...rest)));

app.use(
  '*',
  cors({
    origin: process.env.SAMWELL_ALLOWED_ORIGIN ?? '*',
    // `Authorization` carries the Logto access token every metered route now
    // requires. The device header it replaced is gone: Grand Maester Samwell
    // runs on accounts, so there is nothing anonymous left to allow.
    allowHeaders: ['Content-Type', 'Authorization', ...Object.values(APP_HEADERS)],
    allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  }),
);

/*
 * A copy of the app the server no longer serves is answered 426 before any
 * route sees it (see `app-gate`). Left out: the health check, the gate's own
 * question, which must always be answerable, and the admin routes, which are
 * called with curl rather than by the app.
 */
const UNGATED = ['/health', '/app/gate', '/admin'];
const gate = appGate();
app.use('*', (c, next) => (UNGATED.some((path) => c.req.path.startsWith(path)) ? next() : gate(c, next)));
app.route('/app', appGateRoutes());

app.get('/health', async (c) => {
  const models = await listCloudModels();
  const voices = await voiceCatalog.list();
  return c.json({
    ok: true,
    service: 'samwell-cloud',
    chatReady: Boolean(process.env.OPENROUTER_API_KEY),
    // Alongside `chatReady`, and for the same reason: this is the one piece of
    // configuration whose absence has no symptom until somebody tries to use
    // the thing. Without it every metered route answers 500, and from outside
    // that is indistinguishable from the server being broken. One curl now
    // says which it is.
    accountsReady: Boolean(process.env.LOGTO_ENDPOINT),
    /*
     * The two halves of billing, reported for the same reason as the flags
     * above: neither can be read back from outside, and each one's absence
     * has no symptom until somebody tries to pay.
     *
     * `webhookReady` false means a purchase can never grant credits - the
     * webhook route answers 500 and RevenueCat retries into it. `reconcileReady`
     * false is quieter and worse to debug: the webhook still works, but the
     * REST safety net that covers a late or missed one is silently skipped,
     * so a subscriber whose webhook went astray simply stays on "no plan"
     * with nothing in a log to say why.
     */
    webhookReady: Boolean(process.env.REVENUECAT_WEBHOOK_SECRET),
    reconcileReady: Boolean(process.env.REVENUECAT_SECRET_API_KEY),
    /*
     * Whether DELETE /account can finish. False means the machine-to-machine
     * credentials are missing, the route answers 500, and the app's Delete
     * account button reports a fault the reader cannot do anything about -
     * which is the one failure App Review is looking for here.
     */
    deletionReady: managementConfigured(),
    // Which connected services this deployment can offer. Empty means the
    // token key or the public address is missing, and the app lists none.
    connectors: availableConnectors(),
    // The oldest copies of the app still served (see `app-gate`), so one curl
    // says what a phone below them is being told.
    appGate: gateConfigFromEnv(),
    models: models.map((model) => model.id),
    // Which model the house is paying for on the onboarding route.
    //
    // Reported for the same reason as the two flags above: it is set by an
    // environment variable or a settings row, neither of which can be read
    // back from outside, and getting it wrong has no symptom until somebody's
    // first conversation is served by the wrong model and quietly billed to
    // nobody. Not sensitive — the catalogue is already in this response.
    onboardingModel: await getOnboardingModelId(),
    /*
     * How many models each plan can actually reach, and whether any of them
     * have prices yet.
     *
     * Both are silent failures otherwise. `min_plan` defaults to the dearest
     * tier, deliberately, so a catalogue carried across from before plans
     * existed leaves every cheaper plan with nothing to talk to — a paying
     * reader would open the picker and find it empty, and nothing in a log
     * would say why. A model with no price is the other half: it cannot be
     * charged for, so it has to refuse the turn.
     *
     * One curl says whether the catalogue has been set up for plans.
     */
    modelsByPlan: Object.fromEntries(
      PLAN_ORDER.map((plan) => [plan, modelsForPlan(models, plan).length]),
    ),
    modelsMissingPrices: models
      .filter((model) => model.inputPricePerMillion === null || model.outputPricePerMillion === null)
      .map((model) => model.id),
    /*
     * The same two questions for the cloud voices. An empty catalogue draws
     * an empty Cloud pane, and a voice with no price refuses every piece;
     * neither says anything in a log. Every plan has every voice.
     */
    voicesByPlan: Object.fromEntries(PLAN_ORDER.map((plan) => [plan, voices.length])),
    voicesMissingPrices: voices
      .filter((voice) => voice.pricePerMillionCharacters === null)
      .map((voice) => voice.id),
  });
});

app.get('/models', async (c) => {
  const models = await listCloudModels();
  return c.json({
    models,
    defaultModelId: await getDefaultModelId(),
  });
});

/** The single response shape every admin mutation returns, so one curl always
 * ends with the new full state in hand. */
async function adminModelState(c: Context) {
  return c.json({
    models: await listCloudModels(),
    defaultModelId: await getDefaultModelId(),
  });
}

/*
 * Model management at runtime.
 *
 * The admin sends an identifier and a tier; label, provider, context window,
 * capabilities and prices are pulled from OpenRouter's model metadata (the
 * same source the background refresh reads), so there is no second place where
 * a model's facts are written down and no deploy needed to swap one. A model ID
 * OpenRouter does not know is rejected before it can enter the fallback chain,
 * and OpenRouter being unreachable fails the mutation rather than storing a
 * half-known row.
 *
 * The tier is the one thing that cannot be derived. It is a pricing decision
 * rather than a fact about the model, and it is required rather than defaulted
 * so nobody adds a frontier model to the cheapest plan by omission.
 */
const AddModelSchema = z.object({
  id: z.string().min(1),
  minPlan: z.enum(PLAN_ORDER as unknown as [PlanId, ...PlanId[]]),
  makeDefault: z.boolean().optional(),
});

async function requireFetchedModel(
  id: string,
  minPlan: PlanId,
): Promise<{ model: CloudModelOption; canonicalId: string }> {
  const result = await fetchOpenRouterModel(id, minPlan);
  if (result.kind === 'unknown_id') {
    throw new HTTPException(400, { message: `OpenRouter has no model with id '${id}'.` });
  }
  if (result.kind === 'unreachable') {
    throw new HTTPException(502, { message: 'Could not reach OpenRouter to verify the model.' });
  }
  return { model: result.model, canonicalId: result.canonicalId };
}

app.post('/admin/models', async (c) => {
  requireAdminKey(c);

  const body = await c.req.json();
  const parsed = AddModelSchema.safeParse(body);
  if (!parsed.success) {
    throw new HTTPException(400, { message: parsed.error.message });
  }

  const { model, canonicalId } = await requireFetchedModel(parsed.data.id, parsed.data.minPlan);
  const existing = await listCloudModels();
  if (existing.some((m) => m.id === canonicalId)) {
    // Idempotent: adding an existing ID refreshes its metadata in place,
    // which is also how a stale row gets re-pulled.
    await updateCloudModel(model);
  } else {
    await insertCloudModel(model);
  }
  if (parsed.data.makeDefault) {
    await setDefaultModelToFront(canonicalId);
  }
  return adminModelState(c);
});

/*
 * Model IDs contain a slash ("openai/gpt-5.6-luna"), so these params use
 * `{.+}` to capture across slashes; a plain `:id` stops at the first slash
 * and every lookup would 404.
 */

/**
 * Re-pull a stored model's metadata from OpenRouter, and optionally move it
 * between tiers.
 *
 * The tier is kept unless the body names a new one. A refresh is about the
 * facts OpenRouter publishes, and silently resetting a model's tier because
 * somebody asked for fresh prices would be a pricing change disguised as
 * maintenance.
 */
app.patch('/admin/models/:id{.+}', async (c) => {
  requireAdminKey(c);

  const id = c.req.param('id');
  const known = await listCloudModels();
  const existing = known.find((m) => m.id === id);
  if (!existing) {
    throw new HTTPException(404, { message: `Model '${id}' is not in the catalog.` });
  }

  const body = await c.req.json().catch(() => ({}));
  const parsed = z
    .object({ minPlan: z.enum(PLAN_ORDER as unknown as [PlanId, ...PlanId[]]).optional() })
    .safeParse(body);
  if (!parsed.success) {
    throw new HTTPException(400, { message: parsed.error.message });
  }

  const { model } = await requireFetchedModel(id, parsed.data.minPlan ?? existing.minPlan);
  await updateCloudModel(model);
  return adminModelState(c);
});

app.delete('/admin/models/:id{.+}', async (c) => {
  requireAdminKey(c);

  const id = c.req.param('id');
  const known = await listCloudModels();
  if (!known.some((m) => m.id === id)) {
    throw new HTTPException(404, { message: `Model '${id}' is not in the catalog.` });
  }

  await deleteCloudModel(id);
  return adminModelState(c);
});

app.put('/admin/models/default', async (c) => {
  requireAdminKey(c);

  const body = await c.req.json();
  const parsed = z.object({ id: z.string().min(1) }).safeParse(body);
  if (!parsed.success) {
    throw new HTTPException(400, { message: parsed.error.message });
  }

  const known = await listCloudModels();
  if (!known.some((m) => m.id === parsed.data.id)) {
    throw new HTTPException(404, { message: `Model '${parsed.data.id}' is not in the catalog.` });
  }

  await setDefaultModelToFront(parsed.data.id);
  return adminModelState(c);
});


app.route('/tags', tagsRoutes);
app.route('/chat', chatTitleRoutes);
// The reconciliation of a goal that just ended, beside the Compass routes it
// belongs to.
app.route('/compass', takeawayRoutes);
// What Samwell writes down about someone once a conversation goes quiet.
// The notes go back to the device; nothing is kept here.
app.route('/journey', journalRoutes);
// The free introduction. Authenticated like everything else, granted once per
// account, and the only route here that never writes to `usage_events`.
app.route('/onboarding', onboardingRoutes);
// Free books for an empty library. Under /library because it is about what
// goes into one, not about who is asking.
app.route('/library', gutenbergRoutes);
// The free books catalogue the app browses. Open, read-only and capped per
// caller: the books are free to everyone, so browsing them needs no sign-in.
app.route('/library', gutenbergCatalogRoutes);
// What publishers have asked of the app (no whole posts, no cloud AI, not in
// Explore), for every phone to apply. See `samwell-shared/publishers.ts`.
app.route('/publishers', publisherRoutes);
// What a reader holds, what they spent it on, and insider codes. The store's
// own word about subscriptions arrives on the second of these, from
// RevenueCat, keyed to a secret only it and the deployment know.
app.route('/billing', billingRoutes);
app.route('/billing', billingWebhookRoutes);
app.route('/admin/insider', insiderAdminRoutes);
// Reading a book aloud in a cloud voice, a piece at a time, and the free
// samples a reader tries voices with. See `tts.ts` and `voice-routes.ts`.
app.route('/tts', ttsRoutes);
app.route('/tts', voiceSampleRoutes);
app.route('/admin/voices', voiceAdminRoutes);
// A podcast episode turned into a transcript, as a job the phone starts and
// collects. Scribe fetches the audio by URL; the server never handles it.
app.route('/transcribe', transcribeRoutes);
// Deleting an account, which App Review requires the app to offer and only
// this side can carry out: the Logto user goes with the rows.
app.route('/account', accountRoutes);
// A device that bought a plan without making an account: registering itself,
// trading its secret for a token, and attaching what it bought to an account
// if it later makes one. See `guest-identity.ts`.
app.route('/account', guestRoutes);

// Samwell's turn, billed. See `chat/route.ts`.
app.route('/chat', chatRoutes);
// The reader's connected services: signing in, switching off, disconnecting.
app.route('/connectors', connectorRoutes);

app.onError((err, c) => {
  console.error('[Samwell Cloud] Request failed:', err);
  if (err instanceof HTTPException) {
    return err.getResponse();
  }
  return c.json({ error: 'internal_server_error' }, 500);
});

const port = Number(process.env.PORT ?? 8787);
serve(
  {
    fetch: app.fetch,
    hostname: '0.0.0.0',
    port,
  },
  () => {
    console.log(`Samwell Cloud server listening on http://0.0.0.0:${port}`);
  },
);
