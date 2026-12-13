// The live check W1 could not make: how openrouter/auto behaves with
// `max_price`, and whether `parallel_tool_calls: false` holds.
//
//   OPENROUTER_API_KEY=sk-or-... node docs/1.7.0-workers/reports/W1-probe-router.mjs
//
// Five small requests (at most 300 tokens out each): a few US cents.
const key = process.env.OPENROUTER_API_KEY;
if (!key) throw new Error('Set OPENROUTER_API_KEY');

const HARD =
  'Prove that there are infinitely many primes of the form 4k+3, then say where the same argument breaks for 4k+1.';

const { data: models } = await (await fetch('https://openrouter.ai/api/v1/models')).json();

/** A model's list price in dollars per million tokens. */
function priceOf(id) {
  const model = models.find((m) => m.id === id || m.canonical_slug === id);
  return model && { prompt: Number(model.pricing.prompt) * 1e6, completion: Number(model.pricing.completion) * 1e6 };
}

async function call(label, extra = {}) {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-OpenRouter-Metadata': 'enabled' },
    body: JSON.stringify({
      model: 'openrouter/auto',
      messages: [{ role: 'user', content: HARD }],
      max_tokens: 300,
      ...extra,
      provider: { zdr: true, ...(extra.provider ?? {}) },
    }),
  });
  const body = await res.json();
  const stage = body.openrouter_metadata?.pipeline?.find((s) => s.data?.resolved_models)?.data;
  const result = {
    status: res.status,
    error: body.error,
    model: body.model,
    cost: body.usage?.cost,
    resolved: stage?.resolved_models,
    reason: stage?.reason,
    candidates: stage?.candidates?.map((c) => `${c.model}:${c.effort}`),
    toolCalls: body.choices?.[0]?.message?.tool_calls?.map((t) => t.function.name),
  };
  console.log(`\n== ${label}\n${JSON.stringify(result, null, 1)}`);
  return result;
}

const open = await call('A: no ceiling');
const picked = priceOf(open.model);
if (!picked) throw new Error(`No list price for ${open.model}; run it again.`);

// Half, so a cheaper endpoint of the same model does not slip under it.
const under = { prompt: picked.prompt * 0.5, completion: picked.completion * 0.5 };
const capped = await call(`B: ceiling at half of what A picked (${JSON.stringify(under)})`, {
  provider: { max_price: under },
});
console.log(
  capped.status !== 200
    ? 'VERDICT B: refused. The ceiling only filters; the retry on the cheap model covers it.'
    : capped.model === open.model
      ? `VERDICT B: the same model (${capped.model}) answered under half its price. Check the cost: the ceiling may be ignored.`
      : `VERDICT B: a lower ceiling got another model (${capped.model}). The ceiling steers the pick.`,
);

const nothing = await call('C: ceiling nothing meets', { provider: { max_price: { prompt: 0.0001, completion: 0.0001 } } });
// The same test as `isPriceRefusal` in server/src/chat/price-fallback.ts.
const retries = nothing.error?.code === 404 || /max.?price/i.test(nothing.error?.message ?? '');
console.log(
  retries
    ? 'VERDICT C: the server recognises this refusal and retries.'
    : 'VERDICT C: THE SERVER WOULD NOT RETRY ON THIS. isPriceRefusal needs changing.',
);

const tool = (name) => ({
  type: 'function',
  function: {
    name,
    description: `Look up the ${name} of a book`,
    parameters: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
  },
});
const ask = {
  messages: [{ role: 'user', content: 'Call get_author and get_year for "Dune" at the same time, in one reply.' }],
  tools: [tool('get_author'), tool('get_year')],
  tool_choice: 'auto',
  parallel_tool_calls: false,
};
const first = await call('D: parallel_tool_calls false', ask);
const second = await call('E: parallel_tool_calls false, cheap ceiling', {
  ...ask,
  provider: { max_price: { prompt: 0.15, completion: 0.6 } },
});
for (const [label, run] of [['D', first], ['E', second]]) {
  const count = run.toolCalls?.length ?? 0;
  console.log(
    count > 1
      ? `VERDICT ${label}: ${count} tool calls at once on ${run.model}. parallel_tool_calls did NOT hold.`
      : `VERDICT ${label}: ${count} tool call(s) on ${run.model}.`,
  );
}
