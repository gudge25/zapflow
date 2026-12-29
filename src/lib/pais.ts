// País da empresa da unidade aberta (server/pais.mjs). Fora do Brasil, a tela esconde o que só existe
// no Brasil: Pix, busca de CEP, DataJud e índices do Banco Central. O servidor também bloqueia.
import { useEffect, useState } from 'react';

export type Pais = 'BR' | 'OUTRO';

let atual: Pais = 'BR';
let pedido: Promise<Pais> | null = null;
const ouvintes = new Set<(p: Pais) => void>();

function avisar(p: Pais) {
  atual = p;
  ouvintes.forEach((f) => f(p));
}

/** Lê o país da empresa atual (uma vez; `recarregar` pede de novo, por exemplo depois de mudar). */
export function carregarPais(recarregar = false): Promise<Pais> {
  if (pedido && !recarregar) return pedido;
  pedido = fetch('/api/rede')
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    })
    .then((j) => {
      const p: Pais = j?.empresaAtual?.pais === 'OUTRO' ? 'OUTRO' : 'BR';
      avisar(p);
      return p;
    })
    .catch(() => {
      // Falhou (servidor reiniciando, rede): a próxima tela pergunta de novo.
      pedido = null;
      return atual;
    });
  return pedido;
}

export const paisAtual = () => atual;

/** true quando a empresa está no Brasil (padrão enquanto não carregou). */
export function useNoBrasil(): boolean {
  const [p, setP] = useState<Pais>(atual);
  useEffect(() => {
    ouvintes.add(setP);
    carregarPais().then(setP);
    return () => {
      ouvintes.delete(setP);
    };
  }, []);
  return p === 'BR';
}
