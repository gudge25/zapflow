import i18n from 'i18next';
import { comSimbolo } from '../lib/moeda';
import { initReactI18next } from 'react-i18next';
import pt from './pt.json';
import en from './en.json';
import uk from './uk.json';

// As chaves são os próprios textos em português: o que ainda não foi traduzido continua em português.
// pt.json só guarda o plural (chave_one / chave_other); en e uk usam as regras de plural de cada idioma.
export type Lang = 'pt' | 'en' | 'uk';
const STORAGE = 'zf-lang';

export function getLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE);
    return saved === 'en' || saved === 'uk' ? saved : 'pt';
  } catch {
    return 'pt';
  }
}

i18n.use(initReactI18next).init({
  lng: getLang(),
  fallbackLng: false,
  resources: { pt: { translation: pt }, en: { translation: en }, uk: { translation: uk } },
  keySeparator: false,
  nsSeparator: false,
  initAsync: false,
  interpolation: { escapeValue: false },
});

document.documentElement.lang = getLang() === 'pt' ? 'pt-BR' : getLang();

/** Formato de datas e horas. Valores em dinheiro continuam em BRL. */
export const dateLocale = (): string => ({ pt: 'pt-BR', en: 'en-GB', uk: 'uk-UA' })[getLang()];

/** Termos de uso no idioma da tela (a versão em português é a que vale). */
export const termosDeUsoUrl = (): string => ({ pt: '/termos-de-uso.html', en: '/termos-de-uso.en.html', uk: '/termos-de-uso.uk.html' })[getLang()];

/** Recarrega a página: há textos definidos fora dos componentes, lidos só uma vez. */
export function setLang(lang: Lang) {
  try {
    localStorage.setItem(STORAGE, lang);
  } catch {
    /* sem armazenamento: vale só o padrão */
  }
  window.location.reload();
}

export const tr = (key: string, values?: Record<string, unknown>): string => comSimbolo(String(i18n.t(key, values ?? {})));
