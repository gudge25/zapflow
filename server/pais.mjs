// País da empresa: o que só funciona no Brasil (Pix, CEP, DataJud, índices do Banco Central,
// gateways brasileiros) fica escondido e bloqueado quando a empresa não está no Brasil.
//
// O país é da empresa (rede_empresas.pais), não do idioma de quem opera: uma pessoa que usa a tela
// em ucraniano numa empresa do Brasil continua vendo o Pix. Empresas antigas são do Brasil.
// Numa instalação nova começada em inglês ou ucraniano, a empresa já nasce como "OUTRO".
import { redeDb, obterUnidade, unidadeDaRequisicao } from './rede.mjs';

export const PAISES = ['BR', 'OUTRO'];

const temColuna = redeDb
  .prepare('PRAGMA table_info(rede_empresas)')
  .all()
  .some((c) => c.name === 'pais');
if (!temColuna) redeDb.exec("ALTER TABLE rede_empresas ADD COLUMN pais TEXT NOT NULL DEFAULT 'BR'");

export const paisValido = (p) => (PAISES.includes(String(p || '').toUpperCase()) ? String(p).toUpperCase() : null);

export function paisDaEmpresa(empresaId) {
  const e = redeDb.prepare('SELECT pais FROM rede_empresas WHERE id = ?').get(String(empresaId || ''));
  return e?.pais === 'OUTRO' ? 'OUTRO' : 'BR';
}

export function paisDaUnidade(unidadeId) {
  const u = obterUnidade(unidadeId);
  return u ? paisDaEmpresa(u.empresa_id) : 'BR';
}

/** País da empresa da unidade em que esta requisição (ou rotina) roda. */
export const paisAtual = () => paisDaUnidade(unidadeDaRequisicao());
export const ehBrasil = () => paisAtual() === 'BR';

export function definirPaisDaEmpresa(empresaId, pais) {
  const p = paisValido(pais);
  if (!p) return false;
  redeDb.prepare('UPDATE rede_empresas SET pais = ? WHERE id = ?').run(p, String(empresaId || ''));
  return true;
}

/** Provedores das Conexões que só existem no Brasil (grupo → ids). */
export const PROVEDORES_SO_BRASIL = {
  checkout: ['pix_manual', 'mercadopago', 'asaas'],
  whatsapp: ['zapi', 'uazapi'],
  apis_externas: ['datajud_cnj'],
};
export const provedorSoBrasil = (grupo, provedor) => (PROVEDORES_SO_BRASIL[grupo] || []).includes(provedor);

/** APIs públicas brasileiras do catálogo (Receita, BrasilAPI, Banco Central, CNJ, IBGE, ViaCEP…). */
const DOMINIOS_BRASIL = /(brasilapi\.com\.br|viacep\.com\.br|receitaws\.com\.br|minhareceita\.org|opencnpj|bcb\.gov\.br|datajud|\.jus\.br|ibge\.gov\.br|\.gov\.br|awesomeapi\.com\.br|\.com\.br\/)/i;
export const apiSoBrasil = (item) => DOMINIOS_BRASIL.test(String(item?.url || '')) || /datajud|cnpj|\bcep\b|brasil/i.test(String(item?.id || ''));

/** Só deixa no catálogo o que vale para o país da empresa. */
export const catalogoDoPais = (catalogo) => (ehBrasil() ? catalogo : catalogo.filter((c) => !apiSoBrasil(c)));

// Rotas que só fazem sentido no Brasil. Leitura de cobranças Pix antigas continua liberada.
const ROTAS_SO_BRASIL = [
  ['POST', /^\/api\/settings\/pix$/],
  ['POST', /^\/api\/contacts\/[^/]+\/pix$/],
  ['POST', /^\/api\/finance\/v3\/pix-charges(\/[^/]+\/confirm)?$/],
  ['GET', /^\/api\/mapa\/cep\/[^/]+$/],
  ['POST', /^\/api\/packs\/datajud$/],
];

export const MENSAGEM_SO_BRASIL = 'Este recurso só existe para empresas no Brasil. Quem é dono pode mudar o país da empresa em Central › Empresas.';

/** Bloqueia as rotas brasileiras quando a empresa da unidade não está no Brasil. */
export function soNoBrasilMiddleware(req, res, next) {
  const rota = ROTAS_SO_BRASIL.some(([m, re]) => m === req.method && re.test(req.path));
  const conexao = req.method === 'POST' && req.path.match(/^\/api\/system\/connections\/([^/]+)\/([^/]+)(?:\/(?:activate|test))?$/);
  if (!rota && !(conexao && provedorSoBrasil(conexao[1], conexao[2]))) return next();
  if (ehBrasil()) return next();
  return res.status(403).json({ ok: false, error: MENSAGEM_SO_BRASIL, code: 'SO_BRASIL' });
}
