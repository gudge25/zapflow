// Moeda exibida na unidade. Só muda o símbolo na tela: os valores não são convertidos.
// Os formatadores do app pedem 'BRL'; como em valores.ts, a troca é feita num lugar só.
const CHAVE = 'zf-moeda';
export const MOEDAS = ['BRL', 'UAH', 'USD', 'EUR', 'PLN'] as const;
const SIMBOLOS: Record<string, string> = { BRL: 'R$', UAH: '₴', USD: '$', EUR: '€', PLN: 'zł' };

const lida = () => {
  try {
    const v = localStorage.getItem(CHAVE) || '';
    return SIMBOLOS[v] ? v : 'BRL';
  } catch {
    return 'BRL';
  }
};
let atual = lida();

export const moedaAtual = () => atual;
export const simbolo = () => SIMBOLOS[atual];
export const comSimbolo = (texto: string) => (atual === 'BRL' ? texto : texto.replace(/R\$/g, SIMBOLOS[atual]));

export function definirMoeda(codigo?: string) {
  if (!codigo || !SIMBOLOS[codigo]) return;
  atual = codigo;
  try {
    localStorage.setItem(CHAVE, codigo);
  } catch {
    /* sem armazenamento: vale até recarregar */
  }
}

const trocar = (o?: Intl.NumberFormatOptions): Intl.NumberFormatOptions | undefined =>
  atual !== 'BRL' && o?.style === 'currency' && o.currency === 'BRL' ? { ...o, currency: atual, currencyDisplay: 'narrowSymbol' } : o;

const numeroOriginal = Number.prototype.toLocaleString;
// eslint-disable-next-line no-extend-native
Number.prototype.toLocaleString = function (this: number, locales?: string | string[], opcoes?: Intl.NumberFormatOptions) {
  return numeroOriginal.call(this, locales, trocar(opcoes));
} as typeof Number.prototype.toLocaleString;
const FormatoOriginal = Intl.NumberFormat;
const Trocado = function (locales?: string | string[], opcoes?: Intl.NumberFormatOptions) {
  return new FormatoOriginal(locales, trocar(opcoes));
} as unknown as typeof Intl.NumberFormat;
Trocado.supportedLocalesOf = FormatoOriginal.supportedLocalesOf;
Intl.NumberFormat = Trocado;
