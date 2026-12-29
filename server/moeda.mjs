// Moeda exibida nos textos que o servidor monta. Só o símbolo muda: nada é convertido.
import { getSetting } from './db.mjs';

const SIMBOLOS = { BRL: 'R$', UAH: '₴', USD: '$', EUR: '€', PLN: 'zł' };

export const moedaValida = (m) => (Object.hasOwn(SIMBOLOS, String(m || '')) ? String(m) : null);
export const moedaAtual = () => moedaValida(getSetting('display_currency', 'BRL')) || 'BRL';
export const simbolo = () => SIMBOLOS[moedaAtual()];
export const opcoesDeMoeda = () => {
  const currency = moedaAtual();
  return currency === 'BRL' ? { style: 'currency', currency } : { style: 'currency', currency, currencyDisplay: 'narrowSymbol' };
};
