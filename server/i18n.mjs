// Mensagens de erro da API no idioma da interface de quem pediu.
//
// A tela manda o cabeçalho X-ZapFlow-Lang (en ou uk) quando o idioma escolhido não é o português.
// Aqui só o campo "error" das respostas JSON é traduzido: é o que a tela mostra ao operador.
// O que vai para o cliente final (WhatsApp, Pix, página do cliente) não passa por aqui e segue
// o idioma da empresa, não o do operador. Sem tradução, a mensagem continua em português.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'i18n');
export const CABECALHO_IDIOMA = 'x-zapflow-lang';
const IDIOMAS = ['en', 'uk'];

const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function carregar(lang) {
  const exatas = JSON.parse(readFileSync(path.join(DIR, `${lang}.json`), 'utf8'));
  // Chaves com {{variável}} casam com mensagens montadas: "Aguarde {{seg}}s." ↔ "Aguarde 30s."
  const moldes = Object.entries(exatas)
    .filter(([k]) => /\{\{\w+\}\}/.test(k))
    .map(([k, v]) => {
      const nomes = [];
      const fonte = k
        .split(/(\{\{\w+\}\})/)
        .map((parte) => {
          const m = parte.match(/^\{\{(\w+)\}\}$/);
          if (!m) return escapar(parte);
          nomes.push(m[1]);
          return '([\\s\\S]+?)';
        })
        .join('');
      return { re: new RegExp(`^${fonte}$`), nomes, valor: v, fixo: k.replace(/\{\{\w+\}\}/g, '').length };
    })
    // O molde mais específico (mais texto fixo) ganha: a ordem do arquivo não importa.
    .sort((a, b) => b.fixo - a.fixo);
  return { exatas, moldes };
}

const dicionarios = Object.fromEntries(IDIOMAS.map((l) => [l, carregar(l)]));

export function idiomaDoPedido(req) {
  const lang = String(req.headers?.[CABECALHO_IDIOMA] || '').toLowerCase();
  return IDIOMAS.includes(lang) ? lang : 'pt';
}

/** Traduz uma mensagem do servidor; sem tradução conhecida, devolve a original. */
export function traduzirMensagem(texto, lang) {
  if (typeof texto !== 'string' || !dicionarios[lang]) return texto;
  const { exatas, moldes } = dicionarios[lang];
  if (Object.hasOwn(exatas, texto)) return exatas[texto];
  for (const { re, nomes, valor } of moldes) {
    const m = texto.match(re);
    if (m) return nomes.reduce((acc, nome, i) => acc.split(`{{${nome}}}`).join(m[i + 1]), valor);
  }
  return texto;
}

/** Primeiro middleware: troca o "error" das respostas JSON pelo idioma de quem pediu. */
export function idiomaDasMensagensMiddleware(req, res, next) {
  const lang = idiomaDoPedido(req);
  if (lang === 'pt') return next();
  const json = res.json.bind(res);
  res.json = (corpo) => {
    if (corpo && typeof corpo === 'object' && !Array.isArray(corpo) && typeof corpo.error === 'string') {
      corpo = { ...corpo, error: traduzirMensagem(corpo.error, lang) };
    }
    return json(corpo);
  };
  next();
}
