// Recursos do processo (V2, Fase 4): materiais, compras e dinheiro (custo real, margem, parcela por etapa).
// Cada bloco carrega sozinho e some se a pessoa não tem permissão (compras = Catálogo; dinheiro = Financeiro).
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Boxes, CalendarClock, PackageCheck, Plus, ShoppingCart, Trash2, Wallet } from 'lucide-react';
import { chamar, dataBr, reais, type Processo } from '../lib/processos';
import { tr } from '../i18n';

type Material = {
  id: string;
  productId: string;
  nome: string;
  quantidade: number;
  unidade: string;
  custoUnitCents: number;
  custoCents: number;
  controlaEstoque: boolean;
  reservado: number;
  consumido: number;
  falta: number;
  aCaminho: number;
  livreNoEstoque: number | null;
  status: 'reservado' | 'faltando' | 'usado' | 'liberado' | 'sem_estoque' | 'pendente';
  etapaId: string | null;
  etapa: string | null;
};
type Compra = {
  id: string;
  fornecedor: string;
  status: string;
  statusNome: string;
  totalCents: number;
  itens: { nome: string; quantidade: number; unidade: string }[];
  etapaId: string | null;
  etapa: string | null;
  previstoEm: string | null;
  atrasada: boolean;
  travouEtapa: boolean;
};
type Sugestao = { fornecedores: { fornecedorId: string; fornecedor: string; previstoEm: string; itens: { productId: string; nome: string; quantidade: number; unidade: string; custoUnitCents: number; etapaId: string | null }[] }[]; semFornecedor: { nome: string; quantidade: number; unidade: string }[] };
type Parcela = { id: string; titulo: string; valorCents: number; pagoCents: number; vencimento: string; status: string; etapaId: string | null; etapa: string | null; liberarDias: number | null; parcela: string | null };
type Dinheiro = {
  vendidoCents: number;
  negociadoCents: number;
  recebidoCents: number;
  aReceberCents: number;
  custoPrevistoCents: number | null;
  custoRealCents: number;
  custo: { materiaisCents: number; comprasCents: number; despesasCents: number; horasCents?: number; horasMinutos?: number; extraMinutos?: number };
  margemCents: number;
  margemPct: number | null;
  margemPrevistaPct: number | null;
  parcelas: Parcela[];
  despesas: { id: string; titulo: string; valorCents: number; vencimento: string; status: string }[];
};

const STATUS_MAT: Record<string, { nome: string; tom: string }> = {
  reservado: { nome: tr('reservado'), tom: 'ok' },
  faltando: { nome: tr('faltando'), tom: 'atraso' },
  usado: { nome: tr('usado'), tom: 'feito' },
  liberado: { nome: tr('devolvido'), tom: 'feito' },
  sem_estoque: { nome: tr('sem estoque'), tom: 'pausa' },
  pendente: { nome: tr('pendente'), tom: 'risco' },
};
const qtd = (n: number) => String(Math.round(n * 1000) / 1000).replace('.', ',');
const paraCentavos = (s: string) => Math.round(Number(String(s || '0').replace(/\./g, '').replace(',', '.')) * 100);
const naoNegado = (e: unknown) => (e as { status?: number }).status !== 403;

export function RecursosDoProcesso({ p, onMudou }: { p: Processo; onMudou: () => void }) {
  const aberto = p.status !== 'concluido' && p.status !== 'cancelado';
  const etapasAbertas = p.etapas.filter((e) => e.status !== 'concluida' && e.status !== 'pulada');
  const [materiais, setMateriais] = useState<Material[] | null>(null);
  const [compras, setCompras] = useState<{ compras: Compra[]; sugestao: Sugestao } | null>(null);
  const [dinheiro, setDinheiro] = useState<Dinheiro | null>(null);
  const [produtos, setProdutos] = useState<{ id: string; name: string; unit: string }[] | null>(null);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [novoMat, setNovoMat] = useState<{ product_id: string; quantidade: string; etapa_id: string } | null>(null);
  const [previsao, setPrevisao] = useState<{ id: string; data: string } | null>(null);
  const [despesa, setDespesa] = useState<{ titulo: string; valor: string; pago: boolean } | null>(null);

  const carregar = useCallback(async () => {
    await Promise.all([
      chamar<{ materiais: Material[] }>(`/api/processos/${p.id}/materiais`).then((r) => setMateriais(r.materiais)).catch(() => setMateriais(null)),
      chamar<{ compras: Compra[]; sugestao: Sugestao }>(`/api/processos/${p.id}/compras`).then(setCompras).catch(() => setCompras(null)),
      chamar<Dinheiro>(`/api/processos/${p.id}/dinheiro`).then(setDinheiro).catch(() => setDinheiro(null)),
    ]);
  }, [p.id]);
  useEffect(() => {
    void carregar();
  }, [carregar, p]);
  useEffect(() => {
    chamar<{ products: { id: string; name: string; unit: string; item_type: string }[] }>('/api/catalog/v3/products')
      .then((r) => setProdutos(r.products.filter((x) => !['composite', 'kit'].includes(x.item_type))))
      .catch((e) => (naoNegado(e) ? setProdutos([]) : setProdutos(null)));
  }, []);

  const fazer = async (fn: () => Promise<unknown>, aviso = '') => {
    setOcupado(true);
    setErro('');
    setOk('');
    try {
      await fn();
      if (aviso) setOk(aviso);
      await carregar();
      onMudou();
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Não foi possível.'));
      return false;
    } finally {
      setOcupado(false);
    }
  };

  if (!materiais && !compras && !dinheiro) return null;
  const temAlgo = (materiais?.length || 0) + (compras?.compras.length || 0) > 0 || (dinheiro && (dinheiro.vendidoCents || dinheiro.custoRealCents || dinheiro.parcelas.length));
  const faltando = (materiais || []).filter((m) => m.falta > 0);

  return (
    <section className="rp" aria-label={tr('Recursos do processo')}>
      <h3 className="rp-titulo"><Boxes size={15} /> {tr('Recursos e dinheiro')}</h3>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {ok && <p className="pp-ok" role="status">{ok}</p>}
      {!temAlgo && !aberto && <p className="cab-vazio">{tr('Nenhum material, compra ou custo lançado.')}</p>}

      {dinheiro && (dinheiro.vendidoCents > 0 || dinheiro.custoRealCents > 0) && (
        <div className="rp-numeros">
          <div><small>{tr('Vendido')}</small><strong>{reais(dinheiro.vendidoCents)}</strong>{dinheiro.negociadoCents ? <em>{dinheiro.negociadoCents > 0 ? '+' : ''}{tr('{{valor}} negociado', { valor: reais(dinheiro.negociadoCents) })}</em> : null}</div>
          <div><small>{tr('Recebido')}</small><strong>{reais(dinheiro.recebidoCents)}</strong><em>{tr('{{valor}} a receber', { valor: reais(dinheiro.aReceberCents) })}</em></div>
          <div><small>{tr('Custo real')}</small><strong>{reais(dinheiro.custoRealCents)}</strong>{dinheiro.custoPrevistoCents !== null && <em>{tr('previsto {{valor}}', { valor: reais(dinheiro.custoPrevistoCents) })}</em>}</div>
          <div className={dinheiro.margemPct !== null && dinheiro.margemPrevistaPct !== null && dinheiro.margemPct < dinheiro.margemPrevistaPct - 5 ? 'alerta' : ''}>
            <small>{tr('Margem')}</small>
            <strong>{dinheiro.margemPct !== null ? `${String(dinheiro.margemPct).replace('.', ',')}%` : '—'}</strong>
            <em>{reais(dinheiro.margemCents)}{dinheiro.margemPrevistaPct !== null ? ` · ${tr('prevista {{pct}}%', { pct: String(dinheiro.margemPrevistaPct).replace('.', ',') })}` : ''}</em>
          </div>
        </div>
      )}

      {/* Materiais */}
      {materiais && (materiais.length > 0 || (aberto && produtos)) && (
        <div className="rp-bloco">
          <div className="rp-cabeca">
            <strong>{tr('Materiais')}</strong>
            {aberto && produtos && produtos.length > 0 && !novoMat && <button type="button" className="btn rdt-mini" onClick={() => setNovoMat({ product_id: produtos[0].id, quantidade: '1', etapa_id: '' })}><Plus size={13} /> {tr('Material')}</button>}
          </div>
          {faltando.length > 0 && <p className={`rp-falta${faltando.every((m) => m.aCaminho >= m.falta) ? ' caminho' : ''}`}><AlertTriangle size={14} /> {tr('Falta: {{lista}}', { lista: faltando.map((m) => `${m.nome} (${qtd(m.falta)} ${m.unidade}${m.aCaminho ? `, ${tr('{{qtd}} a caminho', { qtd: qtd(Math.min(m.aCaminho, m.falta)) })}` : ''})`).join(', ') })}</p>}
          {novoMat && produtos && (
            <form
              className="rp-form"
              onSubmit={async (ev) => {
                ev.preventDefault();
                if (await fazer(() => chamar(`/api/processos/${p.id}/materiais`, { method: 'POST', body: { product_id: novoMat.product_id, quantidade: Number(novoMat.quantidade.replace(',', '.')), etapa_id: novoMat.etapa_id || null } }), tr('Material adicionado.'))) setNovoMat(null);
              }}
            >
              <select className="input" aria-label={tr('Item')} value={novoMat.product_id} onChange={(e) => setNovoMat({ ...novoMat, product_id: e.target.value })}>
                {produtos.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
              <input className="input" aria-label={tr('Quantidade')} inputMode="decimal" value={novoMat.quantidade} onChange={(e) => setNovoMat({ ...novoMat, quantidade: e.target.value })} />
              <select className="input" aria-label={tr('Usar em')} value={novoMat.etapa_id} onChange={(e) => setNovoMat({ ...novoMat, etapa_id: e.target.value })}>
                <option value="">{tr('Usar no fim do processo')}</option>
                {etapasAbertas.map((e) => <option key={e.id} value={e.id}>{tr('Usar em “{{etapa}}”', { etapa: e.nome })}</option>)}
              </select>
              <button type="submit" className="btn btn-acao rdt-mini" disabled={ocupado}>{tr('Reservar')}</button>
              <button type="button" className="btn btn-quieto rdt-mini" onClick={() => setNovoMat(null)}>{tr('Cancelar')}</button>
            </form>
          )}
          {materiais.length > 0 && (
            <ul className="rp-lista">
              {materiais.map((m) => (
                <li key={m.id}>
                  <span className="rp-nome">{m.nome}<small>{qtd(m.quantidade)} {m.unidade}{m.custoUnitCents ? ` · ${reais(m.custoCents)}` : ''}</small></span>
                  <span className={`pc-saude mini ${STATUS_MAT[m.status]?.tom || ''}`}>{STATUS_MAT[m.status]?.nome || m.status}{m.status === 'faltando' ? ` ${qtd(m.falta)}` : ''}</span>
                  {aberto && m.consumido === 0 && m.status !== 'liberado' ? (
                    <select className="input rp-etapa" aria-label={tr('Quando usar {{nome}}', { nome: m.nome })} value={m.etapaId || ''} disabled={ocupado} onChange={(e) => fazer(() => chamar(`/api/processos/${p.id}/materiais/${m.id}`, { method: 'POST', body: { etapa_id: e.target.value || null } }))}>
                      <option value="">{tr('no fim do processo')}</option>
                      {etapasAbertas.map((e) => <option key={e.id} value={e.id}>{tr('em “{{etapa}}”', { etapa: e.nome })}</option>)}
                    </select>
                  ) : (
                    <small className="rp-etapa-txt">{m.etapa ? tr('em “{{etapa}}”', { etapa: m.etapa }) : ''}</small>
                  )}
                  {aberto && m.consumido === 0 && m.status !== 'liberado' && (
                    <button type="button" className="btn btn-quieto rdt-mini" aria-label={tr('Tirar {{nome}}', { nome: m.nome })} disabled={ocupado} onClick={() => fazer(() => chamar(`/api/processos/${p.id}/materiais/${m.id}`, { method: 'POST', body: { remover: true } }), tr('Material tirado; a reserva voltou ao estoque.'))}><Trash2 size={13} /></button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Compras */}
      {compras && (compras.compras.length > 0 || (aberto && compras.sugestao.fornecedores.length > 0)) && (
        <div className="rp-bloco">
          <div className="rp-cabeca"><strong>{tr('Compras')}</strong></div>
          {aberto &&
            compras.sugestao.fornecedores.map((g) => {
              const etapa = g.itens.find((i) => i.etapaId)?.etapaId || etapasAbertas[0]?.id || null;
              return (
                <div key={g.fornecedorId} className="rp-sugestao">
                  <span><ShoppingCart size={14} /> {tr('Comprar de')} <strong>{g.fornecedor}</strong>: {g.itens.map((i) => `${qtd(i.quantidade)} ${i.unidade} ${i.nome}`).join(', ')} · {tr('chega em {{data}}', { data: dataBr(g.previstoEm) })}</span>
                  <button
                    type="button"
                    className="btn btn-acao rdt-mini"
                    disabled={ocupado}
                    onClick={() =>
                      fazer(
                        () => chamar(`/api/processos/${p.id}/compras`, { method: 'POST', body: { supplier_id: g.fornecedorId, etapa_id: etapa, previsto_em: g.previstoEm, itens: g.itens.map((i) => ({ product_id: i.productId, quantidade: i.quantidade, custo_unit_cents: i.custoUnitCents })) } }),
                        tr('Compra criada em rascunho e ligada à etapa. Envie ao fornecedor pelo Catálogo › Compras.')
                      )
                    }
                  >
                    {tr('Criar compra')}
                  </button>
                </div>
              );
            })}
          {aberto && compras.sugestao.semFornecedor.length > 0 && <p className="rp-nota">{tr('Sem fornecedor cadastrado: {{lista}}. Cadastre no Catálogo.', { lista: compras.sugestao.semFornecedor.map((i) => i.nome).join(', ') })}</p>}
          {compras.compras.length > 0 && (
            <ul className="rp-lista">
              {compras.compras.map((c) => (
                <li key={c.id}>
                  <span className="rp-nome">{c.fornecedor}<small>{c.itens.map((i) => `${qtd(i.quantidade)} ${i.unidade} ${i.nome}`).join(', ')} · {reais(c.totalCents)}{c.etapa ? ` · ${tr('para “{{etapa}}”', { etapa: c.etapa })}` : ''}</small></span>
                  <span className={`pc-saude mini ${c.status === 'received' ? 'ok' : c.atrasada ? 'atraso' : c.status === 'canceled' ? 'feito' : 'risco'}`}>{c.atrasada ? tr('atrasada') : tr(c.statusNome)}</span>
                  {['draft', 'approved', 'sent'].includes(c.status) ? (
                    previsao?.id === c.id ? (
                      <form
                        className="rp-previsao"
                        onSubmit={async (ev) => {
                          ev.preventDefault();
                          if (await fazer(() => chamar(`/api/processos/${p.id}/compras/${c.id}/previsao`, { method: 'POST', body: { previsto_em: previsao.data } }), tr('Nova data registrada.'))) setPrevisao(null);
                        }}
                      >
                        <input className="input" type="date" required aria-label={tr('Nova data')} value={previsao.data} onChange={(e) => setPrevisao({ ...previsao, data: e.target.value })} />
                        <button type="submit" className="btn btn-acao rdt-mini" disabled={ocupado}>{tr('Ok')}</button>
                      </form>
                    ) : (
                      <span className="rp-acoes">
                        <button type="button" className="pp-link" onClick={() => setPrevisao({ id: c.id, data: c.previstoEm || '' })}><CalendarClock size={12} /> {c.previstoEm ? tr('chega {{data}}', { data: dataBr(c.previstoEm) }) : tr('definir chegada')}</button>
                        <button type="button" className="btn rdt-mini" disabled={ocupado} onClick={() => fazer(() => chamar(`/api/catalog/v3/purchase-orders/${c.id}/receive`, { method: 'POST', body: {} }), tr('Compra recebida: entrou no estoque e ficou reservada para este processo.'))}><PackageCheck size={13} /> {tr('Chegou')}</button>
                      </span>
                    )
                  ) : (
                    <small className="rp-etapa-txt">{c.status === 'received' ? tr('no estoque') : ''}</small>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Dinheiro: parcelas por etapa e despesas */}
      {dinheiro && (dinheiro.parcelas.length > 0 || aberto) && (
        <div className="rp-bloco">
          <div className="rp-cabeca">
            <strong><Wallet size={14} /> {tr('Parcelas e custos')}</strong>
            {aberto && !despesa && <button type="button" className="btn rdt-mini" onClick={() => setDespesa({ titulo: '', valor: '', pago: false })}><Plus size={13} /> {tr('Custo')}</button>}
          </div>
          {despesa && (
            <form
              className="rp-form"
              onSubmit={async (ev) => {
                ev.preventDefault();
                if (await fazer(() => chamar(`/api/processos/${p.id}/dinheiro/despesas`, { method: 'POST', body: { titulo: despesa.titulo, valor_cents: paraCentavos(despesa.valor), pago: despesa.pago } }), tr('Custo lançado no Financeiro, ligado a este processo.'))) setDespesa(null);
              }}
            >
              <input className="input" required autoFocus maxLength={160} aria-label={tr('O que foi')} placeholder={tr('Ex.: frete, domínio, terceirizado')} value={despesa.titulo} onChange={(e) => setDespesa({ ...despesa, titulo: e.target.value })} />
              <input className="input" required inputMode="decimal" aria-label={tr('Valor')} placeholder="0,00" value={despesa.valor} onChange={(e) => setDespesa({ ...despesa, valor: e.target.value.replace(/[^\d,.]/g, '') })} />
              <label className="pp-check"><input type="checkbox" checked={despesa.pago} onChange={(e) => setDespesa({ ...despesa, pago: e.target.checked })} /> {tr('já pago')}</label>
              <button type="submit" className="btn btn-acao rdt-mini" disabled={ocupado}>{tr('Lançar')}</button>
              <button type="button" className="btn btn-quieto rdt-mini" onClick={() => setDespesa(null)}>{tr('Cancelar')}</button>
            </form>
          )}
          {dinheiro.parcelas.length > 0 && (
            <ul className="rp-lista">
              {dinheiro.parcelas.map((f) => {
                const paga = f.pagoCents > 0 || f.status === 'paid';
                return (
                  <li key={f.id}>
                    <span className="rp-nome">{f.parcela ? tr('Parcela {{n}}', { n: f.parcela }) : f.titulo}<small>{reais(f.valorCents)} · {f.status === 'planned' ? `${tr('espera “{{etapa}}”', { etapa: f.etapa })}${f.liberarDias ? ` ${tr('(+{{count}} dia(s))', { count: f.liberarDias })}` : ''}` : tr('vence {{data}}', { data: dataBr(f.vencimento) })}</small></span>
                    <span className={`pc-saude mini ${paga ? 'ok' : f.status === 'overdue' ? 'atraso' : f.status === 'planned' ? 'pausa' : 'risco'}`}>{paga ? tr('paga') : f.status === 'overdue' ? tr('vencida') : f.status === 'planned' ? tr('espera etapa') : tr('a receber')}</span>
                    {!paga && aberto && (f.status === 'planned' || etapasAbertas.length > 0) ? (
                      <select
                        className="input rp-etapa"
                        aria-label={tr('Quando cobrar {{parcela}}', { parcela: f.parcela || f.titulo })}
                        value={f.etapaId || ''}
                        disabled={ocupado}
                        onChange={(e) => fazer(() => chamar(`/api/processos/${p.id}/dinheiro/parcelas/${f.id}`, { method: 'POST', body: { etapa_id: e.target.value || null, dias: f.liberarDias || 0 } }), e.target.value ? tr('A parcela só vence quando a etapa concluir.') : tr('A parcela voltou ao vencimento original.'))}
                      >
                        <option value="">{tr('na data combinada')}</option>
                        {etapasAbertas.map((e) => <option key={e.id} value={e.id}>{tr('quando “{{etapa}}” concluir', { etapa: e.nome })}</option>)}
                      </select>
                    ) : (
                      <small className="rp-etapa-txt" />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {(dinheiro.despesas.length > 0 || dinheiro.custo.materiaisCents > 0 || Boolean(dinheiro.custo.horasCents)) && (
            <p className="rp-nota">
              {tr('Custo real =')} {[dinheiro.custo.materiaisCents ? tr('materiais {{valor}}', { valor: reais(dinheiro.custo.materiaisCents) }) : '', dinheiro.custo.comprasCents ? tr('compras de serviço {{valor}}', { valor: reais(dinheiro.custo.comprasCents) }) : '', dinheiro.custo.horasCents ? `${tr('horas {{valor}}', { valor: reais(dinheiro.custo.horasCents) })} (${Math.floor((dinheiro.custo.horasMinutos || 0) / 60)}h${String((dinheiro.custo.horasMinutos || 0) % 60).padStart(2, '0')}${dinheiro.custo.extraMinutos ? `, ${tr('{{tempo}} extra', { tempo: `${Math.floor(dinheiro.custo.extraMinutos / 60)}h${String(dinheiro.custo.extraMinutos % 60).padStart(2, '0')}` })}` : ''})` : '', ...dinheiro.despesas.map((d) => `${d.titulo.replace(/ · PR-\d+$/, '')} ${reais(d.valorCents)}`)].filter(Boolean).join(' + ')}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
