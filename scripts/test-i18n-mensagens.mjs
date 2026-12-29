/**
 * Mensagens de erro da API no idioma da tela (issue #5).
 * - Sem cabeçalho, ou com pt: a mensagem continua em português.
 * - X-ZapFlow-Lang: en / uk traduz o campo "error"; o resto da resposta não muda.
 * - Mensagem montada (com número no meio) também é traduzida pelo molde {{variável}}.
 * - Mensagem sem tradução passa igual; idioma desconhecido é português.
 * - A página do cliente final (/c/...) não muda com o idioma de quem opera.
 * - Cada molde dos dicionários traduz para a própria entrada (nenhum molde curto "rouba" um longo).
 *   node scripts/test-i18n-mensagens.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { traduzirMensagem, idiomaDoPedido } from '../server/i18n.mjs';
import { startTestServer } from './lib/servidor-de-teste.mjs';

const ROTA = 'Rota de API não encontrada. Reinicie o servidor do ZapFlow e atualize a página.';

// Unidade: dicionário e moldes.
assert.equal(idiomaDoPedido({ headers: {} }), 'pt');
assert.equal(idiomaDoPedido({ headers: { 'x-zapflow-lang': 'EN' } }), 'en');
assert.equal(idiomaDoPedido({ headers: { 'x-zapflow-lang': 'fr' } }), 'pt');
assert.equal(traduzirMensagem(ROTA, 'pt'), ROTA);
assert.equal(traduzirMensagem('Uma mensagem que ninguém traduziu.', 'en'), 'Uma mensagem que ninguém traduziu.');
assert.notEqual(traduzirMensagem('Muitas tentativas de senha nesta conta. Aguarde 30s.', 'uk'), 'Muitas tentativas de senha nesta conta. Aguarde 30s.');
assert.match(traduzirMensagem('Muitas tentativas de senha nesta conta. Aguarde 30s.', 'en'), /30/);

for (const lang of ['en', 'uk']) {
  const dic = JSON.parse(readFileSync(new URL(`../server/i18n/${lang}.json`, import.meta.url), 'utf8'));
  for (const [chave, valor] of Object.entries(dic)) {
    if (!/\{\{\w+\}\}/.test(chave)) continue;
    let i = 0;
    const vals = {};
    const msg = chave.replace(/\{\{(\w+)\}\}/g, (_, n) => (vals[n] ??= `Q${i++}Z`));
    const esperado = valor.replace(/\{\{(\w+)\}\}/g, (_, n) => vals[n]);
    assert.equal(traduzirMensagem(msg, lang), esperado, `${lang}: molde "${chave}" não traduz para a própria entrada`);
  }
}

// Ponta a ponta: o servidor de verdade.
const { api, stop } = await startTestServer();
try {
  const pt = await api('/api/rota-que-nao-existe');
  assert.equal(pt.status, 404);
  assert.equal(pt.json.error, ROTA);

  const en = await api('/api/rota-que-nao-existe', { headers: { 'X-ZapFlow-Lang': 'en' } });
  assert.equal(en.status, 404);
  assert.equal(en.json.error, traduzirMensagem(ROTA, 'en'));
  assert.notEqual(en.json.error, ROTA);

  const uk = await api('/api/rota-que-nao-existe', { headers: { 'X-ZapFlow-Lang': 'uk' } });
  assert.equal(uk.json.error, traduzirMensagem(ROTA, 'uk'));

  // Resposta sem erro não muda.
  const semErro = await api('/api/auth/status', { headers: { 'X-ZapFlow-Lang': 'uk' } });
  assert.ok(semErro.status < 300);
  assert.equal(semErro.json.error, undefined);
  // Cliente final: a página dele segue o idioma da empresa, nunca o cabeçalho do operador.
  const clientePt = await api('/c/token-que-nao-existe');
  const clienteUk = await api('/c/token-que-nao-existe', { headers: { 'X-ZapFlow-Lang': 'uk' } });
  assert.equal(clienteUk.status, clientePt.status);
  assert.equal(clienteUk.text, clientePt.text);
  console.log('ok: mensagens da API no idioma da tela');
} finally {
  stop();
}
