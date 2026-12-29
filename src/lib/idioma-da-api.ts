// As mensagens de erro da API vêm no idioma da tela: o servidor lê este cabeçalho (server/i18n.mjs).
import { getLang } from '../i18n';

/** Cabeçalho que diz ao servidor em que idioma devolver as mensagens de erro da API. */
export const CABECALHO_IDIOMA = 'x-zapflow-lang';

/** Liga uma vez, no começo da tela: pedidos à API levam o idioma (português não precisa). */
export function instalarIdiomaNaApi() {
  const lang = getLang();
  if (lang === 'pt' || typeof window === 'undefined') return;
  const original = window.fetch.bind(window);
  const origem = window.location.origin;
  window.fetch = (entrada, init) => {
    const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    let daApi = false;
    try {
      const u = new URL(url, origem);
      daApi = u.origin === origem && u.pathname.startsWith('/api/');
    } catch {
      /* URL inválida: segue sem cabeçalho */
    }
    if (!daApi) return original(entrada, init);
    const headers = new Headers(init?.headers || (entrada instanceof Request ? entrada.headers : undefined));
    if (!headers.has(CABECALHO_IDIOMA)) headers.set(CABECALHO_IDIOMA, lang);
    return original(entrada, { ...init, headers });
  };
}
