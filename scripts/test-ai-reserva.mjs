import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.ZAPFLOW_TEST_MEMORY = '1';
const { db, setSetting } = await import('../server/db.mjs');
const { processIncomingMessage } = await import('../server/ai.mjs');

db.prepare("INSERT INTO contacts (id, name, phone, created_at) VALUES ('c1', 'Antin', '380000000000', '2026-01-01')").run();
setSetting('ai_config', { provider: 'gemini', model: 'gemini-principal', fallbackModel: 'gemini-vazio, gemini-reserva', apiKey: 'k', autoReply: true });
const chamados = [];
globalThis.fetch = async (url) => {
  chamados.push(String(url).match(/models\/([^:]+):/)?.[1]);
  if (String(url).includes('gemini-vazio')) return { ok: true, status: 200, json: async () => ({ candidates: [] }) };
  return String(url).includes('gemini-principal')
    ? { ok: false, status: 503, json: async () => ({ error: { message: 'high demand' } }) }
    : { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Добрий день!' }] } }] }) };
};
const r = await processIncomingMessage('c1', 'Яка ціна?', { live: true });
assert.equal(r.replyText, 'Добрий день!');
assert.deepEqual(chamados, ['gemini-principal', 'gemini-principal', 'gemini-vazio', 'gemini-reserva']);
console.log('ok: modelo reserva responde quando o principal falha');
process.exit(0);
