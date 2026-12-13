// Does a photo sent through the Auto Router land on a model that can see?
// Costs a few US cents at most.
//
//   OPENROUTER_API_KEY=sk-or-... node docs/1.7.0-workers/reports/W3-probe-vision.mjs
//
// A sends what the server sends for a turn with a photo. B sends the same
// without the list of models, to show what the router would do on its own.
import { crc32, deflateSync } from 'node:zlib';

const key = process.env.OPENROUTER_API_KEY;
if (!key) {
  console.error('Set OPENROUTER_API_KEY.');
  process.exit(1);
}

// The models a fresh server database allows for a photo (`chat/vision.ts`
// reads the live rows).
const SEEING = [
  'z-ai/glm-5.3-flash',
  'openai/gpt-6-luna-pro',
  'anthropic/claude-haiku-5.5',
  'anthropic/claude-sonnet-5.5',
  'openai/gpt-6.1-sol',
  'anthropic/claude-opus-5.5',
  'x-ai/grok-4.7',
  'moonshotai/kimi-k3',
];

/** A solid red square, as a PNG. */
function redSquare(size = 96) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(size).fill([220, 20, 20]).flat())]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array(size).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const url = `data:image/png;base64,${redSquare().toString('base64')}`;

async function ask(name, extra) {
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'openrouter/auto',
      provider: { zdr: true },
      max_tokens: 2000,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'What colour is this square? Answer with one word.' },
            { type: 'image_url', image_url: { url } },
          ],
        },
      ],
      ...extra,
    }),
  });
  const json = await response.json();
  const answer = json.choices?.[0]?.message?.content ?? '';
  const sawIt = /red/i.test(answer);
  const listed = SEEING.some((id) => json.model?.startsWith(id));
  console.log(`${name}: status=${response.status} served=${json.model ?? '-'} answer=${JSON.stringify(answer)}`);
  if (json.error) console.log(`   error: ${JSON.stringify(json.error)}`);
  return { ok: response.ok, sawIt, listed };
}

const a = await ask('A (as the server sends it)', { plugins: [{ id: 'auto-router', allowed_models: SEEING }] });
console.log(
  a.ok && a.sawIt && a.listed
    ? 'A VERDICT: PASS. The router stayed on the list and the model saw the picture.'
    : `A VERDICT: FAIL (answered=${a.ok} saw=${a.sawIt} onTheList=${a.listed}).`,
);

const b = await ask('B (router alone)', {});
console.log(`B VERDICT: for information only. The model ${b.sawIt ? 'saw' : 'did NOT see'} the picture.`);
