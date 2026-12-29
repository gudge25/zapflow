// Falhas passageiras do provedor de IA (modelo sobrecarregado, limite por minuto, erro 5xx):
// vale esperar um pouco e tentar de novo. Chave errada, modelo inexistente ou falta de saldo não mudam sozinhos.
const STATUS = new Set([429, 500, 502, 503, 504, 529]);
const TEXTO = /high demand|overloaded|temporar|try again|rate.?limit|provider returned error|fetch failed|econnreset/i;
const DEFINITIVO = /insufficient_quota|billing|credit balance|payment required/i;

export const ESPERAS_MS = [2000, 5000, 10000];

export function falhaPassageira(err) {
  const msg = String(err?.message || err || '');
  if (DEFINITIVO.test(msg)) return false;
  return STATUS.has(Number(err?.status)) || TEXTO.test(msg);
}
