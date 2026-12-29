/**
 * País da empresa: recursos só do Brasil somem e ficam bloqueados fora do Brasil.
 * - Empresa existente é do Brasil: Pix, CEP e provedores brasileiros aparecem.
 * - Dono muda o país para OUTRO: Pix, CEP, DataJud e Z-API/UAZAPI/Asaas/Mercado Pago/Pix recusam (403 SO_BRASIL)
 *   e somem das Conexões e dos números de WhatsApp; APIs brasileiras somem do catálogo.
 * - Fora do Brasil o endereço da unidade aceita código postal e estado/região livres.
 * - País inválido é recusado; voltar para BR libera de novo.
 *   node scripts/test-pais-da-empresa.mjs
 */
import assert from 'node:assert/strict';
import { startTestServer } from './lib/servidor-de-teste.mjs';

const { api, stop } = await startTestServer();
const BR = ['pix_manual', 'mercadopago', 'asaas', 'zapi', 'uazapi'];
const provedoresDasConexoes = async () => (await api('/api/system/connections')).json.groups.flatMap((g) => g.provedores.map((p) => p.id));
try {
  const rede = (await api('/api/rede')).json;
  const empresaId = rede.empresaAtual.id;
  assert.equal(rede.empresaAtual.pais, 'BR', 'empresa existente é do Brasil');
  for (const id of BR) assert.ok((await provedoresDasConexoes()).includes(id), `${id} aparece no Brasil`);

  // Número Z-API criado enquanto a empresa estava no Brasil.
  const zapi = await api('/api/whatsapp/numeros', { method: 'POST', body: { nome: 'Z-API antigo', provedor: 'zapi', cor: '#16a34a', config: { instancia: 'i1', token: 't1' } } });
  assert.equal(zapi.status, 200, zapi.text);

  const invalido = await api(`/api/rede/empresas/${empresaId}`, { method: 'PATCH', body: { pais: 'XX' } });
  assert.equal(invalido.status, 400);

  const mudou = await api(`/api/rede/empresas/${empresaId}`, { method: 'PATCH', body: { pais: 'OUTRO' } });
  assert.equal(mudou.status, 200, mudou.text);
  assert.equal(mudou.json.empresa.pais, 'OUTRO');
  assert.equal((await api('/api/rede')).json.empresaAtual.pais, 'OUTRO');

  const bloqueios = [
    ['POST', '/api/settings/pix', { key: 'x@y.com' }],
    ['POST', '/api/contacts/qualquer/pix', { amount: 10 }],
    ['POST', '/api/finance/v3/pix-charges', { amount_cents: 1000 }],
    ['GET', '/api/mapa/cep/01001000'],
    ['POST', '/api/packs/datajud', { cnj_number: '00008323520184013202' }],
    ['POST', '/api/system/connections/checkout/asaas', { fields: {} }],
    ['POST', '/api/system/connections/whatsapp/zapi', { fields: {} }],
    ['POST', '/api/whatsapp/numeros', { nome: 'Z', provedor: 'zapi' }],
    ['PATCH', `/api/whatsapp/numeros/${zapi.json.numero.id}`, { nome: 'Outro nome' }],
    ['POST', '/api/system/connections/checkout/asaas/activate', {}],
    ['POST', '/api/system/connections/whatsapp/uazapi/test', {}],
  ];
  for (const [method, p, body] of bloqueios) {
    const r = await api(p, { method, body });
    assert.equal(r.status, 403, `${method} ${p} → ${r.status} ${r.text}`);
    assert.equal(r.json.code, 'SO_BRASIL', `${method} ${p}`);
  }
  const conexoes = await provedoresDasConexoes();
  for (const id of BR) assert.ok(!conexoes.includes(id), `${id} some fora do Brasil`);
  assert.ok(conexoes.includes('stripe') && conexoes.includes('meta'), 'provedores do mundo continuam');
  const numeros = (await api('/api/whatsapp/numeros')).json.provedores.map((p) => p.id);
  assert.ok(!numeros.includes('zapi') && !numeros.includes('uazapi') && numeros.includes('meta'));
  const catalogo = (await api('/api/system/apis/health')).json;
  const boot = (await api('/api/bootstrap')).json;
  if (boot?.apiCatalog) assert.ok(!boot.apiCatalog.some((c) => /brasilapi|bcb\.gov|datajud|receitaws|viacep/i.test(c.url || '')), 'catálogo sem APIs brasileiras');
  assert.ok(catalogo.ok);

  // Endereço fora do Brasil: código postal com letras e estado/região livre ficam como digitados.
  const unidadeId = rede.unidadeAtual.id;
  const end = await api(`/api/rede/unidades/${unidadeId}`, { method: 'PATCH', body: { cep: 'SW1A 1AA', uf: 'Kyiv Oblast', cidade: 'Kyiv' } });
  assert.equal(end.status, 200, end.text);
  const u = (await api('/api/rede')).json.unidadeAtual;
  assert.equal(u.cep, 'SW1A 1AA');
  assert.equal(u.uf, 'Kyiv Oblast');

  // Volta para o Brasil: libera de novo.
  await api(`/api/rede/empresas/${empresaId}`, { method: 'PATCH', body: { pais: 'BR' } });
  assert.ok((await provedoresDasConexoes()).includes('pix_manual'));
  const cep = await api('/api/mapa/cep/01001000');
  assert.notEqual(cep.json?.code, 'SO_BRASIL');
  console.log('ok: país da empresa esconde e bloqueia o que é só do Brasil');
} finally {
  stop();
}
