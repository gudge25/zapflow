import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.ZAPFLOW_TEST_MEMORY = '1';
const { callBYOK } = await import('../server/ai.mjs');

const ok = { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'oi' }] } }] }) };
const erro = (status, message) => ({ ok: false, status, json: async () => ({ error: { message } }) });
const chamar = async (respostas, extra = {}) => {
  let chamadas = 0;
  const r = await callBYOK({
    system: 's', messages: [{ role: 'user', content: 'oi' }], providerOverride: 'gemini', apiKeyOverride: 'k',
    maxRetries: 3, retryDelaysMs: [0], fetchImpl: async () => respostas[Math.min(chamadas++, respostas.length - 1)], ...extra,
  });
  return { r, chamadas };
};

let t = await chamar([erro(503, 'This model is currently experiencing high demand.'), ok]);
assert.equal(t.r.ok, true);
assert.equal(t.chamadas, 2);

t = await chamar([erro(429, 'Provider returned error')]);
assert.equal(t.r.ok, false);
assert.equal(t.chamadas, 4, 'uma tentativa e três repetições');

for (const [status, msg] of [[401, 'API key not valid'], [429, 'insufficient_quota'], [404, 'model not found']]) {
  t = await chamar([erro(status, msg)]);
  assert.equal(t.chamadas, 1, msg);
}

t = await chamar([erro(503, 'overloaded')], { maxRetries: 0 });
assert.equal(t.chamadas, 1);
console.log('ok: repete só falhas passageiras da IA');
process.exit(0);
