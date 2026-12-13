/**
 * The most the router may pay per token for this reader's next request.
 *
 * Worked out from what they have left, the same way on every plan. With a full
 * balance it is far above any model's price and changes nothing; near empty it
 * leaves only the lighter models, so a lighter brain answers instead of a
 * refusal.
 */
import { FORECAST_WORKLOAD } from 'samwell-shared';

/** Room left for the reply, its reasoning included. */
export const CEILING_REPLY_TOKENS = 2_000;

/** `provider.max_price`: dollars per million tokens, in and out. */
export interface MaxPrice {
  prompt: number;
  completion: number;
}

const PER_MILLION = 1_000_000;

/**
 * Half of what is left may go on reading the request and half on writing the
 * reply, so a model priced at the ceiling on both still fits the balance.
 *
 * The prompt is never assumed smaller than a typical turn's: a short first
 * message still carries the persona and the tool schemas, and a tool call
 * sends the lot again.
 */
export function maxPriceFor({
  neurons,
  creditValue,
  promptTokens,
}: {
  neurons: number;
  /** Dollars one neuron buys. */
  creditValue: number;
  /** The estimate of what this request sends. */
  promptTokens: number;
}): MaxPrice {
  const half = (Math.max(0, neurons) * creditValue) / 2;
  const perMillion = (tokens: number) => Number(((half / tokens) * PER_MILLION).toFixed(4));
  return {
    prompt: perMillion(Math.max(promptTokens, FORECAST_WORKLOAD.inputTokens)),
    completion: perMillion(CEILING_REPLY_TOKENS),
  };
}
