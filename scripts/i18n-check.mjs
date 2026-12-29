// Confere as traduções da interface (src/i18n) e das mensagens do servidor (server/i18n).
//
//   node scripts/i18n-check.mjs                 tudo; sai com erro se faltar algo
//   node scripts/i18n-check.mjs --files a.tsx   só estes arquivos (texto sem tr() e chaves sem tradução)
//   --en frag.en.json --uk frag.uk.json --pt frag.pt.json        soma dicionários extras (rascunho de tradução)
//
// O que confere:
//   1. en.json e uk.json têm as mesmas chaves e as mesmas {{variáveis}} da chave em português.
//   2. Plural: chave base com _one/_other (pt, en) e _one/_few/_many/_other (uk).
//   3. Todo tr('texto') do código tem tradução em en e uk.
//   4. Texto de tela sem tr(): texto solto no JSX e title / placeholder / aria-label / alt.
//      Para ignorar uma linha: comentário i18n-ignore na mesma linha.
//   --literais: também lista textos em aspas fora de tr() que parecem português (só relatório; pode ter falso alarme).
//   5. Listas fixas do servidor mostradas na tela (CATALOGOS_DO_SERVIDOR): rótulos com tradução em en e uk.
//   6. Toda mensagem error: '...' do servidor tem tradução em server/i18n/en.json e uk.json.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name) => {
  const out = [];
  for (let i = 0; i < args.length; i++) if (args[i] === name) for (let j = i + 1; j < args.length && !args[j].startsWith('--'); j++) out.push(args[j]);
  return out;
};
const readJson = (p) => JSON.parse(readFileSync(path.resolve(ROOT, p), 'utf8'));

const PLURAL = { pt: ['one', 'other'], en: ['one', 'other'], uk: ['one', 'few', 'many', 'other'] };
const SUFFIX = /_(zero|one|two|few|many|other)$/;
const vars = (s) => [...String(s).matchAll(/\{\{\s*([\w.]+)[^}]*\}\}/g)].map((m) => m[1]).sort();
const sameVars = (a, b) => JSON.stringify([...new Set(a)]) === JSON.stringify([...new Set(b)]);

const problems = [];
const warn = (msg) => problems.push(msg);

function checkDicts(label, dicts) {
  const bases = {};
  for (const [lang, dict] of Object.entries(dicts)) {
    bases[lang] = new Set();
    for (const [key, value] of Object.entries(dict)) {
      const base = key.replace(SUFFIX, '');
      bases[lang].add(base);
      if (typeof value !== 'string' || !value.trim()) warn(`${label} ${lang}: tradução vazia para "${key}"`);
      // A variável {{count}} pode faltar numa forma de plural ("um cliente").
      const want = vars(base).filter((v) => !(SUFFIX.test(key) && v === 'count'));
      const got = vars(value).filter((v) => !(SUFFIX.test(key) && v === 'count'));
      if (!sameVars(want, got)) warn(`${label} ${lang}: variáveis diferentes em "${key}" → "${value}"`);
      if (SUFFIX.test(key) && !vars(base).includes('count')) warn(`${label} ${lang}: plural sem {{count}} na chave "${base}"`);
    }
    for (const base of bases[lang]) {
      const forms = PLURAL[lang] ?? PLURAL.en;
      const has = forms.filter((f) => `${base}_${f}` in dict);
      if (has.length && has.length !== forms.length) warn(`${label} ${lang}: plural incompleto em "${base}" (precisa de ${forms.join(', ')})`);
    }
  }
  if (dicts.en && dicts.uk) {
    for (const b of bases.en) if (!bases.uk.has(b)) warn(`${label}: "${b}" existe em en e falta em uk`);
    for (const b of bases.uk) if (!bases.en.has(b)) warn(`${label}: "${b}" existe em uk e falta em en`);
  }
  if (dicts.pt) {
    for (const b of bases.pt) if (!bases.en.has(b)) warn(`${label}: plural "${b}" está em pt e falta em en`);
  }
  return bases;
}

const has = (dict, key) => key in dict || `${key}_other` in dict;

// ---------- interface ----------
const extraEn = Object.assign({}, ...opt('--en').map(readJson));
const extraUk = Object.assign({}, ...opt('--uk').map(readJson));
const extraPt = Object.assign({}, ...opt('--pt').map(readJson));
const ui = {
  pt: { ...readJson('src/i18n/pt.json'), ...extraPt },
  en: { ...readJson('src/i18n/en.json'), ...extraEn },
  uk: { ...readJson('src/i18n/uk.json'), ...extraUk },
};
checkDicts('src/i18n', ui);

function walk(dir, exts) {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) return walk(p, exts);
    return exts.some((e) => p.endsWith(e)) ? [p] : [];
  });
}

const only = opt('--files').map((f) => path.resolve(ROOT, f));
const sourceFiles = only.length ? only : walk(path.join(ROOT, 'src'), ['.ts', '.tsx']).filter((f) => !f.endsWith('.d.ts'));

// Palavras que não se traduzem (marcas, siglas, unidades).
const KEEP = new Set(
  'zapflow whatsapp pix google calendar claude openai gpt api url csv pdf html json cep cpf cnpj mcp ia ok id sdk webhook waha baileys meta instagram facebook tiktok gmail maplibre brl r$ qr pagecraft kanban crm sla nps ux ui uuid ip http https www com br e-mail email status skills dashboard workspace follow-up apis central get post put delete patch online offline login logout email chatbot bot lead leads'.split(' '),
);
const looksLikeText = (s) => {
  if (/:\/\/|^[\w.-]+@[\w.-]+$/.test(s.trim())) return false;
  const words = s.match(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’-]{2,}/g);
  return !!words && words.some((w) => !KEEP.has(w.toLowerCase()));
};
const UI_ATTRS = new Set(['title', 'placeholder', 'aria-label', 'alt']);
const LITERAIS = args.includes('--literais');
// Português: acento típico ou palavra comum de frase.
const PT = /[ãõçáéíóúâêô]|\b(não|você|para|com|uma|sem|ainda|aqui|salvar|salvo|erro|falha|nenhum|nenhuma|clique|carregando)\b/i;
const insideTr = (node) => {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isCallExpression(p) && ts.isIdentifier(p.expression) && ['tr', 't', 'nomePadrao'].includes(p.expression.text)) return true;
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) return true;
    if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(p.operatorToken.kind)) return true;
    if (ts.isJsxAttribute(p) && p.name.getText() === 'i18nKey') return true;
  }
  return false;
};

for (const file of sourceFiles) {
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');
  const rel = path.relative(ROOT, file);
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const at = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
  const ignored = (node) => /i18n-ignore/.test(lines[at(node)] ?? '');
  const visit = (node) => {
    // tr('chave') precisa estar traduzido.
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'tr') {
      const a = node.arguments[0];
      if (a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a))) {
        const key = a.text;
        for (const lang of ['en', 'uk']) if (!has(ui[lang], key)) warn(`${rel}:${at(node) + 1} sem tradução ${lang}: "${key}"`);
        const plural = node.arguments[1] && /\bcount\b/.test(node.arguments[1].getText(sf));
        if (plural && !has(ui.pt, key) && /\{\{count\}\}/.test(key)) warn(`${rel}:${at(node) + 1} plural sem formas em pt.json: "${key}"`);
      } else if (a && (ts.isTemplateExpression(a) || (ts.isBinaryExpression(a) && a.operatorToken.kind === ts.SyntaxKind.PlusToken)) && !ignored(node)) {
        // tr(valor) para mostrar um dado traduzido é válido; texto montado dentro do tr() nunca casa com a chave.
        warn(`${rel}:${at(node) + 1} tr() com texto montado: use um texto fixo com {{variáveis}}`);
      }
    }
    // <Trans i18nKey="..."> também precisa estar traduzido.
    if (ts.isJsxAttribute(node) && node.name.getText(sf) === 'i18nKey' && node.initializer && ts.isStringLiteral(node.initializer)) {
      const key = node.initializer.text;
      for (const lang of ['en', 'uk']) if (!has(ui[lang], key)) warn(`${rel}:${at(node) + 1} sem tradução ${lang}: "${key}"`);
    }
    if (!ignored(node)) {
      if (LITERAIS && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node))) {
        const txt = ts.isTemplateExpression(node) ? node.getText(sf) : node.text;
        if (txt.includes(' ') && PT.test(txt) && looksLikeText(txt) && !insideTr(node) && !/^(\.|\/|#|--|var\()/.test(txt.trim())) {
          warn(`${rel}:${at(node) + 1} literal: "${txt.replace(/\s+/g, ' ').slice(0, 90)}"`);
        }
      }
      if (ts.isJsxText(node) && looksLikeText(node.text)) warn(`${rel}:${at(node) + 1} texto sem tr(): "${node.text.trim().slice(0, 70)}"`);
      if (ts.isJsxAttribute(node) && UI_ATTRS.has(node.name.getText(sf)) && node.initializer && ts.isStringLiteral(node.initializer) && looksLikeText(node.initializer.text)) {
        warn(`${rel}:${at(node) + 1} ${node.name.getText(sf)} sem tr(): "${node.initializer.text.slice(0, 70)}"`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

// Nomes padrão do servidor (src/lib/nomes-padrao.ts) chegam por tr(variável): conferir à parte.
if (!only.length) {
  const padrao = readFileSync(path.join(ROOT, 'src/lib/nomes-padrao.ts'), 'utf8');
  for (const [, nome] of padrao.matchAll(/^\s+'([^']+)',$/gm)) for (const lang of ['en', 'uk']) if (!has(ui[lang], nome)) warn(`src/lib/nomes-padrao.ts: nome padrão sem tradução ${lang}: "${nome}"`);
  for (const key of Object.keys(ui.pt)) if (!SUFFIX.test(key)) warn(`src/i18n/pt.json: só formas de plural aqui, não "${key}"`);
}

// Listas fixas do servidor que a tela mostra (traduzidas na tela com tr(valor)): todo texto em campo de rótulo
// precisa de tradução em en e uk. Marca, sigla ou texto que não vai para a tela: comentário i18n-ignore na linha.
const CATALOGOS_DO_SERVIDOR = [
  'server/api-catalog.mjs',
  'server/api-catalog-extra.mjs',
  'server/garimpo-system.mjs',
  'server/niche-playbooks.mjs',
  'server/tracking-v3.mjs',
  'server/tracking-adapters.mjs',
  'server/voice.mjs',
  'server/doc-templates.mjs',
  'server/mesa.mjs',
  'server/rastro.mjs',
  'server/chat-interno.mjs',
  'server/processos.mjs',
  'server/google-calendar.mjs',
  'server/regras.mjs',
];
const CAMPO_DE_ROTULO = /\b(nome|label|rotulo|titulo|title|descricao|description|dica|hint|resumo|name|category|validationNote|crmUse|blurb|promise|pergunta|badge)\s*:\s*'((?:[^'\\\n]|\\.)+)'/g;
if (!only.length) {
  for (const rel of CATALOGOS_DO_SERVIDOR) {
    const text = readFileSync(path.join(ROOT, rel), 'utf8');
    const lines = text.split('\n');
    for (const m of text.matchAll(CAMPO_DE_ROTULO)) {
      const valor = m[2].replace(/\\'/g, "'");
      const line = text.slice(0, m.index).split('\n').length;
      if (!looksLikeText(valor) || /i18n-ignore/.test(lines[line - 1])) continue;
      for (const lang of ['en', 'uk']) if (!has(ui[lang], valor)) warn(`${rel}:${line} texto de catálogo sem tradução ${lang}: "${valor.slice(0, 80)}"`);
    }
  }
}

// ---------- servidor ----------
if (!only.length) {
  const srv = { en: readJson('server/i18n/en.json'), uk: readJson('server/i18n/uk.json') };
  checkDicts('server/i18n', srv);
  for (const file of walk(path.join(ROOT, 'server'), ['.mjs'])) {
    const text = readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    for (const m of text.matchAll(/\berror:\s*'((?:[^'\\\n]|\\.)+)'/g)) {
      const key = m[1].replace(/\\'/g, "'");
      if (!looksLikeText(key)) continue;
      const line = text.slice(0, m.index).split('\n').length;
      for (const lang of ['en', 'uk']) if (!has(srv[lang], key)) warn(`${rel}:${line} mensagem do servidor sem tradução ${lang}: "${key}"`);
    }
  }
}

if (problems.length) {
  console.log(problems.join('\n'));
  console.log(`\n${problems.length} problema(s) de tradução.`);
  process.exit(1);
}
console.log('Traduções ok.');
