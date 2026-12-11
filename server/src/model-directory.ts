/**
 * Every model OpenRouter lists, for naming and pricing whichever one the
 * router picked.
 *
 * Held in memory and filled by the refresh in `model-context.ts`. The router
 * chooses from its own pool, so the answer can come from a model that has no
 * row in `cloud_models`; this is where its name and price are looked up.
 * Before the first refresh lands the database's own rows are all there is.
 */
import type { CloudModelOption, ModelPricing } from 'samwell-shared';

export interface KnownModel {
  id: string;
  /** The dated id a response can carry, such as `anthropic/claude-haiku-5.5-20261007`. */
  canonicalId: string | null;
  label: string;
  /** Null when OpenRouter publishes no price. */
  pricing: ModelPricing | null;
}

let listed: KnownModel[] = [];

export function rememberModels(models: KnownModel[]): void {
  listed = models;
}

/** "Anthropic: Claude Sonnet 5.5" is shown as "Claude Sonnet 5.5". */
export function modelLabel(name: string): string {
  return name.replace(/^[^:]{1,40}:\s+/, '').trim();
}

export function knownFromCatalogue(model: CloudModelOption): KnownModel {
  const { inputPricePerMillion, outputPricePerMillion, cachedInputPricePerMillion } = model;
  return {
    id: model.id,
    canonicalId: null,
    label: modelLabel(model.label),
    pricing:
      inputPricePerMillion != null && outputPricePerMillion != null
        ? { inputPricePerMillion, outputPricePerMillion, cachedInputPricePerMillion }
        : null,
  };
}

/** A date OpenRouter appends to an id: eight digits at the end. */
const DATE_SUFFIX = /-\d{8}$/;

/**
 * The entry a served model id names: itself, its dated form, or the id with
 * the date taken off.
 */
export function matchModel(models: readonly KnownModel[], servedId: string): KnownModel | null {
  const undated = servedId.replace(DATE_SUFFIX, '');
  return (
    models.find((model) => model.id === servedId) ??
    models.find((model) => model.canonicalId === servedId) ??
    models.find((model) => model.id === undated) ??
    null
  );
}

/**
 * Look up the model that answered: OpenRouter's list first, then the
 * database's rows.
 */
export function findServedModel(servedId: string, catalogue: CloudModelOption[]): KnownModel | null {
  return matchModel(listed, servedId) ?? matchModel(catalogue.map(knownFromCatalogue), servedId);
}
