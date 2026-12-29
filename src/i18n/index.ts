import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json';
import uk from './uk.json';

// As chaves são os próprios textos em português: o que ainda não foi traduzido continua em português.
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
  resources: { en: { translation: en }, uk: { translation: uk } },
  keySeparator: false,
  nsSeparator: false,
  initAsync: false,
  interpolation: { escapeValue: false },
});

document.documentElement.lang = getLang() === 'pt' ? 'pt-BR' : getLang();

/** Formato de datas e horas. Valores em dinheiro continuam em BRL. */
export const dateLocale = (): string => ({ pt: 'pt-BR', en: 'en-GB', uk: 'uk-UA' })[getLang()];

/** Recarrega a página: há textos definidos fora dos componentes, lidos só uma vez. */
export function setLang(lang: Lang) {
  try {
    localStorage.setItem(STORAGE, lang);
  } catch {
    /* sem armazenamento: vale só o padrão */
  }
  window.location.reload();
}

export const tr = (key: string, values?: Record<string, unknown>): string => String(i18n.t(key, values ?? {}));
