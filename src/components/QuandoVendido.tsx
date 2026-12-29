// "O que acontece quando é vendido" (V2, Fase 4): no editor do item do catálogo.
// Liga o item a um modelo de processo, mostra materiais e fornecedores e marca se é recorrente.
// Fica dentro do formulário do produto, então não usa <form>: cada mudança salva na hora.
import React, { useEffect, useState } from 'react';
import { Repeat, Workflow } from 'lucide-react';
import { chamar, reais } from '../lib/processos';
import { PacoteDoItem } from './Pacotes';
import { tr } from '../i18n';

type QV = {
  modelo: { id: string; nome: string } | null;
  modelos: { id: string; nome: string }[];
  materiais: { nome: string; quantidade: number; unidade: string }[];
  fornecedores: { nome: string; precoCents: number; prazoDias: number; preferido: boolean }[];
  controlaEstoque: boolean;
  recorrente: boolean;
  recorrenciaDias: number | null;
};

export function QuandoVendido({ productId }: { productId: string }) {
  const [qv, setQv] = useState<QV | null>(null);
  const [erro, setErro] = useState('');
  const [salvo, setSalvo] = useState('');
  const [dias, setDias] = useState('30');
  useEffect(() => {
    chamar<QV>(`/api/catalog/quando-vendido/${productId}`)
      .then((r) => {
        setQv(r);
        setDias(String(r.recorrenciaDias || 30));
      })
      .catch(() => setQv(null));
  }, [productId]);
  if (!qv) return null;
  const salvar = async (body: Record<string, unknown>, msg: string) => {
    setErro('');
    setSalvo('');
    try {
      const r = await chamar<QV>(`/api/catalog/quando-vendido/${productId}`, { method: 'PUT', body });
      setQv(r);
      setSalvo(msg);
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Não foi possível salvar.'));
    }
  };
  return (
    <fieldset className="qv" aria-label={tr('Quando é vendido')}>
      <legend><Workflow size={13} /> {tr('Quando é vendido')}</legend>
      <label className="qv-linha">
        <span>{tr('Abre o processo')}</span>
        <select className="input" value={qv.modelo?.id || ''} onChange={(e) => salvar({ modelo_id: e.target.value || null }, e.target.value ? tr('Ao vender, o processo abre sozinho com este modelo.') : tr('Ao vender, nenhum processo abre.'))}>
          <option value="">{tr('Nenhum (só a venda)')}</option>
          {qv.modelos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
        </select>
      </label>
      <div className="qv-linha">
        <span>{tr('Materiais')}</span>
        <small>{qv.materiais.length ? tr('{{materiais}}: reservados do estoque quando o processo abre.', { materiais: qv.materiais.map((m) => `${String(m.quantidade).replace('.', ',')} ${m.unidade} ${m.nome}`).join(', ') }) : qv.controlaEstoque ? tr('O próprio item sai do estoque.') : tr('Nenhum (monte a composição acima para reservar materiais).')}</small>
      </div>
      <div className="qv-linha">
        <span>{tr('Fornecedor')}</span>
        <small>{qv.fornecedores.length ? qv.fornecedores.map((f) => `${f.nome}${f.preferido ? ` (${tr('preferido')})` : ''}: ${reais(f.precoCents)}, ${tr('{{count}} dias', { count: f.prazoDias })}`).join(' · ') : tr('Nenhum ligado a este item.')}</small>
      </div>
      <div className="qv-linha">
        <span><Repeat size={12} /> {tr('Recorrente')}</span>
        <span className="qv-rec">
          <label className="pp-check"><input type="checkbox" checked={qv.recorrente} onChange={(e) => salvar({ recorrente: e.target.checked, recorrencia_dias: Number(dias) }, e.target.checked ? tr('Recorrente a cada {{count}} dias.', { count: Number(dias) }) : tr('Não é recorrente.'))} /> {tr('o cliente compra de novo')}</label>
          {qv.recorrente && (
            <>
              {tr('a cada')}
              <input className="input qv-dias" type="number" min={1} max={3650} aria-label={tr('Dias')} value={dias} onChange={(e) => setDias(e.target.value)} onBlur={() => Number(dias) !== qv.recorrenciaDias && salvar({ recorrente: true, recorrencia_dias: Number(dias) }, tr('Recorrente a cada {{count}} dias.', { count: Number(dias) }))} />
              {tr('dia(s)')}
            </>
          )}
        </span>
      </div>
      <PacoteDoItem productId={productId} />
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {salvo && <p className="pp-ok" role="status">{salvo}</p>}
    </fieldset>
  );
}
