// Carteira e continuidade (V2, Fase 5).
// - CarteiraCliente: na cabine do cliente. Dono, ciclo, frequência de compra, perdido/reativar e o pós-venda.
// - CarteiraPainel: aba "Carteira" em Clientes. O que fazer hoje (pós-venda), reativação, em risco e a
//   carteira por vendedor, com transferência.
import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Check, FileText, HeartPulse, Plus, RefreshCw, Send, UserRound, Users, X } from 'lucide-react';
import { chamar, dataBr, hojeIso, reais } from '../lib/processos';
import { emitZapFlowSync } from '../lib/liveSync';
import { tr } from '../i18n';

type Pessoa = { id: string; nome: string };
export type PosVenda = {
  id: string;
  clienteId: string;
  cliente: string;
  vendedorId: string | null;
  vendedor: string;
  tipo: string;
  tipoNome: string;
  titulo: string;
  data: string;
  vencido: boolean;
  hoje: boolean;
  mensagem: string;
  dados: { pct?: number | null; novoCents?: number; valorCents?: number; indice?: string | null };
  status: 'aberto' | 'feito' | 'cancelado';
  origem: string;
  processo: { id: string; numero: string; titulo: string } | null;
  contratoId: string | null;
  propostaId: string | null;
  feitoEm: string | null;
  feitoPor: string | null;
  nota: string;
};
type CarteiraDoCliente = {
  vendedorId: string | null;
  vendedor: string;
  ciclo: string;
  cicloNome: string;
  cicloMotivo: string;
  frequenciaDias: number | null;
  ultimaCompra: string | null;
  proximaCompra: string | null;
  posVenda: PosVenda[];
  vendedores: Pessoa[];
  motivosPerda: string[];
  tipos: Record<string, string>;
};

export const CICLO_TOM: Record<string, string> = { lead: '', ativo: 'ok', em_risco: 'risco', inativo: 'pausa', perdido: 'atraso' };
const CICLO_NOME: Record<string, string> = { lead: tr('Lead'), ativo: tr('Ativo'), em_risco: tr('Em risco'), inativo: tr('Inativo'), perdido: tr('Perdido') };
// Nomes como vêm do servidor; a tela traduz com tr() na hora de mostrar.
const TIPOS_PADRAO: Record<string, string> = { retorno: 'Retorno', garantia: 'Garantia', revisao: 'Revisão', recompra: 'Recompra', renovacao: 'Renovação', upsell: 'Vender mais', outro: 'Outro' };
const msg = (e: unknown, p: string) => (e instanceof Error ? e.message : p);

export function CicloPill({ ciclo, mini }: { ciclo: string; mini?: boolean }) {
  return <span className={`pc-saude ${CICLO_TOM[ciclo] || ''}${mini ? ' mini' : ''}`}>{CICLO_NOME[ciclo] || ciclo}</span>;
}

/** Uma tarefa de pós-venda com as ações (mandar, feito, adiar, cancelar, proposta de renovação). */
export function PosVendaItem({ pv, mostrarCliente, abrirCliente, onMudou, abrirPropostas }: { pv: PosVenda; mostrarCliente?: boolean; abrirCliente?: (id: string) => void; onMudou: () => unknown; abrirPropostas?: () => void }) {
  const [modo, setModo] = useState<null | 'mandar' | 'feito' | 'adiar'>(null);
  const [texto, setTexto] = useState(pv.mensagem);
  const [nota, setNota] = useState('');
  const [data, setData] = useState(pv.data < hojeIso() ? hojeIso() : pv.data);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [comLink, setComLink] = useState(false);
  const fazer = async (fn: () => Promise<unknown>) => {
    setOcupado(true);
    setErro('');
    try {
      await fn();
      setModo(null);
      await onMudou();
    } catch (e) {
      setErro(msg(e, tr('Não foi possível.')));
    } finally {
      setOcupado(false);
    }
  };
  const aberto = pv.status === 'aberto';
  return (
    <li className={`pv-item${pv.vencido ? ' vencido' : ''}${pv.hoje ? ' hoje' : ''}${aberto ? '' : ' fechado'}`}>
      <div className="pv-linha">
        <span className={`pv-tipo t-${pv.tipo}`}>{tr(pv.tipoNome)}</span>
        <div className="pv-texto">
          <strong>
            {mostrarCliente && (
              <button type="button" className="pv-cliente" onClick={() => abrirCliente?.(pv.clienteId)}>
                {pv.cliente}
              </button>
            )}
            {mostrarCliente && ' · '}
            {pv.titulo}
          </strong>
          <span>
            {aberto ? (pv.vencido ? tr('atrasado: era {{data}}', { data: dataBr(pv.data) }) : pv.hoje ? tr('hoje') : dataBr(pv.data)) : pv.status === 'feito' ? `${tr('feito {{data}}', { data: pv.feitoEm ? dataBr(pv.feitoEm) : '' })}${pv.feitoPor ? ` ${tr('por {{nome}}', { nome: pv.feitoPor })}` : ''}` : tr('cancelado')}
            {pv.processo && ` · ${pv.processo.numero}`}
            {mostrarCliente && pv.vendedor && ` · ${pv.vendedor}`}
            {pv.nota && ` · ${pv.nota}`}
          </span>
          {pv.tipo === 'renovacao' && pv.dados?.novoCents !== undefined && (
            <span className="pv-reajuste">
              {pv.dados.pct !== null && pv.dados.pct !== undefined ? `${reais(pv.dados.valorCents || 0)} → ${reais(pv.dados.novoCents)} (${pv.dados.indice} ${String(pv.dados.pct).replace('.', ',')}%)` : `${reais(pv.dados.valorCents || 0)} · ${pv.dados.indice ? tr('não consegui buscar o {{indice}}', { indice: pv.dados.indice }) : tr('sem índice no contrato')}`}
            </span>
          )}
        </div>
        {aberto && (
          <div className="pv-acoes">
            {pv.tipo === 'renovacao' && pv.contratoId && (
              <button
                type="button"
                className="btn"
                disabled={ocupado}
                onClick={() =>
                  fazer(async () => {
                    const r = await chamar<{ propostaId: string; jaExistia?: boolean }>(`/api/pos-venda/${pv.id}/renovar`, { method: 'POST' });
                    setAviso(r.jaExistia ? tr('A proposta de renovação já existe em Propostas.') : tr('Proposta de renovação criada (rascunho) em Propostas.'));
                    setComLink(true);
                    emitZapFlowSync(['proposals']);
                  })
                }
              >
                <FileText size={13} /> {pv.propostaId ? tr('Ver proposta') : tr('Gerar proposta')}
              </button>
            )}
            <button type="button" className="btn" onClick={() => setModo(modo === 'mandar' ? null : 'mandar')}>
              <Send size={13} /> {tr('Mandar')}
            </button>
            <button type="button" className="btn" onClick={() => setModo(modo === 'feito' ? null : 'feito')}>
              <Check size={13} /> {tr('Feito')}
            </button>
            <button type="button" className="btn pp-icone" title={tr('Adiar')} aria-label={tr('Adiar')} onClick={() => setModo(modo === 'adiar' ? null : 'adiar')}>
              <CalendarClock size={14} />
            </button>
            <button type="button" className="btn pp-icone" title={tr('Cancelar esta tarefa')} aria-label={tr('Cancelar esta tarefa')} disabled={ocupado} onClick={() => fazer(() => chamar(`/api/pos-venda/${pv.id}/cancelar`, { method: 'POST', body: {} }))}>
              <X size={14} />
            </button>
          </div>
        )}
      </div>
      {modo === 'mandar' && (
        <div className="pv-form">
          <textarea className="input" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={tr('Mensagem para o cliente')} />
          <div className="pv-form-botoes">
            <button
              type="button"
              className="btn btn-acao"
              disabled={ocupado || !texto.trim()}
              onClick={() =>
                fazer(async () => {
                  const r = await chamar<{ enviado: boolean; motivo: string | null }>(`/api/pos-venda/${pv.id}/mandar`, { method: 'POST', body: { texto } });
                  setComLink(false);
                  setAviso(r.enviado ? tr('Mandado pelo WhatsApp.') : r.motivo ? tr('Guardado na conversa; o WhatsApp não enviou ({{motivo}}).', { motivo: r.motivo }) : tr('Guardado na conversa; o WhatsApp não enviou.'));
                })
              }
            >
              <Send size={13} /> {tr('Mandar no WhatsApp e marcar feito')}
            </button>
            <button type="button" className="btn" onClick={() => setModo(null)}>{tr('Voltar')}</button>
          </div>
        </div>
      )}
      {modo === 'feito' && (
        <div className="pv-form">
          <input className="input" value={nota} onChange={(e) => setNota(e.target.value)} placeholder={tr('Como foi? (opcional, ex.: gostou, quer orçamento do quarto)')} />
          <div className="pv-form-botoes">
            <button type="button" className="btn btn-acao" disabled={ocupado} onClick={() => fazer(() => chamar(`/api/pos-venda/${pv.id}/feito`, { method: 'POST', body: { nota } }))}>
              <Check size={13} /> {tr('Marcar feito')}
            </button>
            <button type="button" className="btn" onClick={() => setModo(null)}>{tr('Voltar')}</button>
          </div>
        </div>
      )}
      {modo === 'adiar' && (
        <div className="pv-form pv-form-linha">
          <input className="input" type="date" min={hojeIso()} value={data} onChange={(e) => setData(e.target.value)} />
          <button type="button" className="btn btn-acao" disabled={ocupado || !data} onClick={() => fazer(() => chamar(`/api/pos-venda/${pv.id}/adiar`, { method: 'POST', body: { data } }))}>
            {tr('Adiar')}
          </button>
          <button type="button" className="btn" onClick={() => setModo(null)}>{tr('Voltar')}</button>
        </div>
      )}
      {aviso && (
        <p className="pv-aviso" role="status">
          {aviso}
          {comLink && abrirPropostas && (
            <button type="button" className="cart-link" onClick={abrirPropostas}>{tr('Abrir Propostas')}</button>
          )}
        </p>
      )}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
    </li>
  );
}

function NovoPosVenda({ clienteId, tipos, onFeito, onCancelar }: { clienteId: string; tipos: Record<string, string>; onFeito: () => unknown; onCancelar: () => void }) {
  const [f, setF] = useState({ tipo: 'retorno', titulo: '', data: hojeIso(), mensagem: '' });
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const salvar = async () => {
    setOcupado(true);
    setErro('');
    try {
      await chamar('/api/pos-venda', { method: 'POST', body: { cliente_id: clienteId, ...f } });
      await onFeito();
    } catch (e) {
      setErro(msg(e, tr('Não foi possível agendar.')));
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div className="pv-novo">
      <div className="pv-novo-linha">
        <select className="input" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} aria-label={tr('Tipo')}>
          {Object.entries(tipos).filter(([k]) => k !== 'renovacao').map(([k, v]) => <option key={k} value={k}>{tr(v)}</option>)}
        </select>
        <input className="input pv-novo-titulo" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder={tr('O que fazer (ex.: ligar para saber se ficou bom)')} aria-label={tr('O que fazer')} />
        <input className="input" type="date" min={hojeIso()} value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} aria-label={tr('Quando')} />
      </div>
      <textarea className="input" rows={2} value={f.mensagem} onChange={(e) => setF({ ...f, mensagem: e.target.value })} placeholder={tr('Mensagem pronta para o cliente (opcional)')} />
      <div className="pv-form-botoes">
        <button type="button" className="btn btn-acao" disabled={ocupado || !f.titulo.trim()} onClick={salvar}>{tr('Agendar')}</button>
        <button type="button" className="btn" onClick={onCancelar}>{tr('Cancelar')}</button>
      </div>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
    </div>
  );
}

/** Bloco da cabine do cliente. */
export function CarteiraCliente({ clienteId, sinal, abrirPropostas }: { clienteId: string; sinal?: unknown; abrirPropostas?: () => void }) {
  const [c, setC] = useState<CarteiraDoCliente | null>(null);
  const [erro, setErro] = useState('');
  const [trocando, setTrocando] = useState<string | null>(null);
  const [motivoTroca, setMotivoTroca] = useState('');
  const [freq, setFreq] = useState('');
  const [perdendo, setPerdendo] = useState(false);
  const [perda, setPerda] = useState({ motivo: '', detalhe: '' });
  const [novo, setNovo] = useState(false);
  const [verFeitos, setVerFeitos] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const r = await chamar<CarteiraDoCliente>(`/api/contacts/${clienteId}/carteira`);
      setC(r);
      setFreq(r.frequenciaDias ? String(r.frequenciaDias) : '');
      setErro('');
    } catch (e) {
      setErro(msg(e, tr('Falha ao carregar a carteira.')));
    }
  }, [clienteId]);
  useEffect(() => {
    void carregar();
  }, [carregar, sinal]);

  const acao = async (url: string, body: unknown) => {
    setErro('');
    try {
      const r = await chamar<CarteiraDoCliente>(url, { method: 'POST', body });
      setC(r);
      setFreq(r.frequenciaDias ? String(r.frequenciaDias) : '');
      emitZapFlowSync(['customers']);
      return true;
    } catch (e) {
      setErro(msg(e, tr('Não foi possível.')));
      return false;
    }
  };

  if (!c) return erro ? <p className="proposal-error" role="alert">{erro}</p> : null;
  const abertos = c.posVenda.filter((p) => p.status === 'aberto');
  const fechados = c.posVenda.filter((p) => p.status !== 'aberto');
  const tipos = c.tipos || TIPOS_PADRAO;

  return (
    <section className="cab-bloco cart" aria-label={tr('Carteira')}>
      <div className="cab-cabeca">
        <h3><HeartPulse size={16} /> {tr('Carteira')}</h3>
        <div className="cart-ciclo">
          <CicloPill ciclo={c.ciclo} />
          {c.cicloMotivo && <span className="cart-motivo">{c.cicloMotivo}</span>}
        </div>
      </div>

      <div className="cart-grade">
        <label className="cart-campo">
          <span>{tr('Vendedor dono')}</span>
          <select
            className="input"
            value={trocando ?? c.vendedorId ?? ''}
            onChange={(e) => {
              setTrocando(e.target.value);
              setMotivoTroca('');
            }}
          >
            {!c.vendedorId && <option value="">{tr('Sem dono: escolha')}</option>}
            {c.vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
            {c.vendedorId && !c.vendedores.some((v) => v.id === c.vendedorId) && <option value={c.vendedorId}>{tr('{{nome}} (sem acesso)', { nome: c.vendedor })}</option>}
          </select>
        </label>
        <label className="cart-campo">
          <span>{tr('Compra a cada')}</span>
          <span className="cart-freq">
            <input className="input" inputMode="numeric" value={freq} onChange={(e) => setFreq(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="—" aria-label={tr('Frequência de compra em dias')} />
            <span>{tr('dias')}</span>
            {(freq || '') !== (c.frequenciaDias ? String(c.frequenciaDias) : '') && (
              <button type="button" className="btn" onClick={() => acao(`/api/contacts/${clienteId}/frequencia`, { dias: freq ? Number(freq) : null })}>{tr('Salvar')}</button>
            )}
          </span>
        </label>
        <div className="cart-campo">
          <span>{tr('Última compra')}</span>
          <strong>{c.ultimaCompra ? dataBr(c.ultimaCompra) : '—'}</strong>
        </div>
        <div className="cart-campo">
          <span>{tr('Próxima esperada')}</span>
          <strong className={c.proximaCompra && c.proximaCompra < hojeIso() ? 'cart-passou' : ''}>{c.proximaCompra ? dataBr(c.proximaCompra) : '—'}</strong>
        </div>
      </div>

      {trocando !== null && trocando !== (c.vendedorId ?? '') && (
        <div className="pv-form pv-form-linha">
          <input className="input" value={motivoTroca} onChange={(e) => setMotivoTroca(e.target.value)} placeholder={c.vendedorId ? tr('Motivo da troca (fica no histórico)') : tr('Observação (opcional)')} />
          <button
            type="button"
            className="btn btn-acao"
            disabled={!trocando}
            onClick={async () => {
              if (await acao(`/api/contacts/${clienteId}/vendedor`, { vendedor_id: trocando, motivo: motivoTroca })) setTrocando(null);
            }}
          >
            {c.vendedorId ? tr('Trocar dono') : tr('Definir dono')}
          </button>
          <button type="button" className="btn" onClick={() => setTrocando(null)}>{tr('Voltar')}</button>
        </div>
      )}

      <div className="cart-pv-cabeca">
        <strong>{tr('Pós-venda')}</strong>
        <div className="cart-pv-botoes">
          {c.ciclo === 'perdido' ? (
            <button type="button" className="btn" onClick={() => acao(`/api/contacts/${clienteId}/reativar`, {})}>
              <RefreshCw size={13} /> {tr('Reativar cliente')}
            </button>
          ) : (
            !perdendo && <button type="button" className="btn btn-quieto" onClick={() => setPerdendo(true)}>{tr('Marcar como perdido')}</button>
          )}
          {!novo && (
            <button type="button" className="btn" onClick={() => setNovo(true)}>
              <Plus size={13} /> {tr('Pós-venda')}
            </button>
          )}
        </div>
      </div>

      {perdendo && (
        <div className="pv-form">
          <div className="pv-novo-linha">
            <select className="input" value={perda.motivo} onChange={(e) => setPerda({ ...perda, motivo: e.target.value })} aria-label={tr('Motivo da perda')}>
              <option value="">{tr('Por que perdeu?')}</option>
              {c.motivosPerda.map((m) => <option key={m} value={m}>{tr(m)}</option>)}
            </select>
            <input className="input pv-novo-titulo" value={perda.detalhe} onChange={(e) => setPerda({ ...perda, detalhe: e.target.value })} placeholder={perda.motivo === 'Outro' ? tr('Conte o motivo') : tr('Detalhe (opcional)')} />
          </div>
          <p className="ng-nota">{tr('Sai da recompra e do "vender mais". Garantia e o que já está contratado continuam.')}</p>
          <div className="pv-form-botoes">
            <button
              type="button"
              className="btn btn-perigo"
              disabled={!perda.motivo}
              onClick={async () => {
                if (await acao(`/api/contacts/${clienteId}/perdido`, perda)) {
                  setPerdendo(false);
                  setPerda({ motivo: '', detalhe: '' });
                }
              }}
            >
              {tr('Marcar perdido')}
            </button>
            <button type="button" className="btn" onClick={() => setPerdendo(false)}>{tr('Voltar')}</button>
          </div>
        </div>
      )}

      {novo && <NovoPosVenda clienteId={clienteId} tipos={tipos} onCancelar={() => setNovo(false)} onFeito={async () => (setNovo(false), carregar())} />}

      {abertos.length ? (
        <ul className="pv-lista">
          {abertos.map((p) => <PosVendaItem key={p.id} pv={p} onMudou={carregar} abrirPropostas={abrirPropostas} />)}
        </ul>
      ) : (
        !novo && <p className="cab-vazio">{tr('Nada agendado. O pós-venda do modelo entra sozinho quando um processo termina; itens recorrentes agendam a recompra.')}</p>
      )}
      {fechados.length > 0 && (
        <button type="button" className="cart-link" onClick={() => setVerFeitos(!verFeitos)}>
          {verFeitos ? tr('Esconder') : tr('Ver {{count}} encerrada(s) nos últimos 60 dias', { count: fechados.length })}
        </button>
      )}
      {verFeitos && (
        <ul className="pv-lista">
          {fechados.map((p) => <PosVendaItem key={p.id} pv={p} onMudou={carregar} />)}
        </ul>
      )}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
    </section>
  );
}

// ── Aba "Carteira" em Clientes ──────────────────────────────────────────
type ClienteCarteira = { id: string; nome: string; telefone: string; ciclo: string; cicloMotivo: string; vendedorId: string | null; vendedor: string; frequenciaDias: number | null; ultimaCompra: string | null; proximaCompra: string | null };
type Painel = {
  resumo: Record<string, number> & { semDono: number };
  clientes: ClienteCarteira[];
  posVenda: PosVenda[];
  reativacao: ClienteCarteira[];
  emRisco: ClienteCarteira[];
  podeVerTodos: boolean;
  vendedor: string;
  vendedores: Pessoa[];
};

export function CarteiraPainel({ abrirCliente, abrirPropostas }: { abrirCliente: (id: string) => void; abrirPropostas?: () => void }) {
  const [quem, setQuem] = useState('');
  const [p, setP] = useState<Painel | null>(null);
  const [erro, setErro] = useState('');
  const [ciclo, setCiclo] = useState<string>('');
  const [transf, setTransf] = useState<{ de: string; para: string; motivo: string } | null>(null);
  const [aviso, setAviso] = useState('');

  const carregar = useCallback(async () => {
    try {
      const r = await chamar<Painel>(`/api/carteira${quem ? `?vendedor=${encodeURIComponent(quem)}` : ''}`);
      setP(r);
      if (!quem) setQuem(r.vendedor);
      setErro('');
    } catch (e) {
      setErro(msg(e, tr('Falha ao carregar a carteira.')));
    }
  }, [quem]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (!p) return <p className="cab-vazio">{erro || tr('Carregando a carteira…')}</p>;
  const hoje = p.posVenda.filter((x) => x.vencido || x.hoje);
  const semana = p.posVenda.filter((x) => !x.vencido && !x.hoje);
  const lista = ciclo ? p.clientes.filter((c) => c.ciclo === ciclo) : p.clientes;

  const Linha = ({ c, extra }: { c: ClienteCarteira; extra?: string }) => (
    <li>
      <button type="button" className="cart-cli" onClick={() => abrirCliente(c.id)}>
        <strong>{c.nome}</strong>
        <span>{extra || c.cicloMotivo}{p.podeVerTodos && c.vendedor ? ` · ${c.vendedor}` : ''}</span>
      </button>
    </li>
  );

  return (
    <div className="cart-painel">
      <div className="cart-topo">
        {p.podeVerTodos ? (
          <label className="cart-campo cart-quem">
            <span>{tr('Carteira de')}</span>
            <select className="input" value={quem} onChange={(e) => setQuem(e.target.value)}>
              <option value="todos">{tr('Todos os vendedores')}</option>
              <option value="eu">{tr('Minha carteira')}</option>
              <option value="sem_dono">{tr('Sem dono ({{n}})', { n: p.resumo.semDono })}</option>
              {p.vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
            </select>
          </label>
        ) : (
          <strong className="cart-titulo"><UserRound size={16} /> {tr('Minha carteira')}</strong>
        )}
        <div className="cart-resumo" role="group" aria-label={tr('Filtrar por ciclo')}>
          {(['ativo', 'em_risco', 'inativo', 'lead', 'perdido'] as const).map((k) => (
            <button key={k} type="button" className={`cart-num ${CICLO_TOM[k]}${ciclo === k ? ' sel' : ''}`} onClick={() => setCiclo(ciclo === k ? '' : k)} aria-pressed={ciclo === k}>
              <strong>{p.resumo[k] || 0}</strong>
              <span>{CICLO_NOME[k]}</span>
            </button>
          ))}
        </div>
        {p.podeVerTodos && !transf && (
          <button type="button" className="btn" onClick={() => setTransf({ de: '', para: '', motivo: '' })}>
            <Users size={14} /> {tr('Transferir carteira')}
          </button>
        )}
      </div>

      {transf && (
        <div className="cab-bloco">
          <strong>{tr('Transferir carteira')}</strong>
          <div className="pv-novo-linha">
            <select className="input" value={transf.de} onChange={(e) => setTransf({ ...transf, de: e.target.value })} aria-label={tr('De quem')}>
              <option value="">{tr('De quem')}</option>
              {p.vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
            </select>
            <select className="input" value={transf.para} onChange={(e) => setTransf({ ...transf, para: e.target.value })} aria-label={tr('Para quem')}>
              <option value="">{tr('Para quem')}</option>
              {p.vendedores.filter((v) => v.id !== transf.de).map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
            </select>
            <input className="input pv-novo-titulo" value={transf.motivo} onChange={(e) => setTransf({ ...transf, motivo: e.target.value })} placeholder={tr('Motivo (ex.: saiu da equipe)')} />
          </div>
          <div className="pv-form-botoes">
            <button
              type="button"
              className="btn btn-acao"
              disabled={!transf.de || !transf.para || !transf.motivo.trim()}
              onClick={async () => {
                try {
                  const r = await chamar<{ transferidos: number }>('/api/carteira/transferir', { method: 'POST', body: transf });
                  setAviso(tr('{{count}} cliente(s) transferido(s).', { count: r.transferidos }));
                  setTransf(null);
                  await carregar();
                } catch (e) {
                  setErro(msg(e, tr('Não foi possível transferir.')));
                }
              }}
            >
              {tr('Transferir todos os clientes')}
            </button>
            <button type="button" className="btn" onClick={() => setTransf(null)}>{tr('Voltar')}</button>
          </div>
        </div>
      )}
      {aviso && <p className="pv-aviso" role="status">{aviso}</p>}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}

      {ciclo ? (
        <section className="cab-bloco">
          <div className="cab-cabeca">
            <h3><CicloPill ciclo={ciclo} /> {tr('{{count}} cliente(s)', { count: lista.length })}</h3>
            <button type="button" className="cart-link" onClick={() => setCiclo('')}>{tr('Voltar ao dia')}</button>
          </div>
          {lista.length ? <ul className="cart-lista">{lista.map((c) => <Linha key={c.id} c={c} />)}</ul> : <p className="cab-vazio">{tr('Ninguém aqui.')}</p>}
        </section>
      ) : (
        <div className="cart-colunas">
          <section className="cab-bloco">
            <h3><CalendarClock size={16} /> {tr('Fazer hoje ({{n}})', { n: hoje.length })}</h3>
            {hoje.length ? (
              <ul className="pv-lista">{hoje.map((x) => <PosVendaItem key={x.id} pv={x} mostrarCliente abrirCliente={abrirCliente} onMudou={carregar} abrirPropostas={abrirPropostas} />)}</ul>
            ) : (
              <p className="cab-vazio">{tr('Nenhum pós-venda para hoje.')}</p>
            )}
            {semana.length > 0 && (
              <>
                <h4 className="cart-sub">{tr('Próximos 14 dias ({{n}})', { n: semana.length })}</h4>
                <ul className="pv-lista">{semana.map((x) => <PosVendaItem key={x.id} pv={x} mostrarCliente abrirCliente={abrirCliente} onMudou={carregar} abrirPropostas={abrirPropostas} />)}</ul>
              </>
            )}
          </section>
          <div className="cart-lado">
            <section className="cab-bloco">
              <h3><HeartPulse size={16} /> {tr('Em risco ({{n}})', { n: p.emRisco.length })}</h3>
              {p.emRisco.length ? <ul className="cart-lista">{p.emRisco.map((c) => <Linha key={c.id} c={c} />)}</ul> : <p className="cab-vazio">{tr('Ninguém em risco.')}</p>}
            </section>
            <section className="cab-bloco">
              <h3><RefreshCw size={16} /> {tr('Reativar ({{n}})', { n: p.reativacao.length })}</h3>
              {p.reativacao.length ? (
                <ul className="cart-lista">{p.reativacao.map((c) => <Linha key={c.id} c={c} extra={c.ultimaCompra ? `${tr('última compra {{data}}', { data: dataBr(c.ultimaCompra) })}${c.proximaCompra ? ` · ${tr('esperada {{data}}', { data: dataBr(c.proximaCompra) })}` : ''}` : c.cicloMotivo} />)}</ul>
              ) : (
                <p className="cab-vazio">{tr('Ninguém sumido. Quem passa da data de recompra ou fica muito tempo sem comprar aparece aqui.')}</p>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

/** Editor do pós-venda dentro do modelo de processo. */
export function PosVendaDoModelo({ modeloId }: { modeloId: string }) {
  const [itens, setItens] = useState<{ tipo: string; titulo: string; dias: number; mensagem: string }[] | null>(null);
  const [tipos, setTipos] = useState<Record<string, string>>(TIPOS_PADRAO);
  const [estado, setEstado] = useState('');
  const [sujo, setSujo] = useState(false);
  useEffect(() => {
    chamar<{ itens: typeof itens; tipos: Record<string, string> }>(`/api/processos/modelos/${modeloId}/pos-venda`).then(
      (r) => {
        setItens(r.itens || []);
        setTipos(r.tipos);
      },
      () => setItens([])
    );
  }, [modeloId]);
  if (!itens) return null;
  const mudar = (i: number, patch: Partial<(typeof itens)[number]>) => {
    setItens(itens.map((x, n) => (n === i ? { ...x, ...patch } : x)));
    setSujo(true);
    setEstado('');
  };
  const salvar = async () => {
    try {
      const r = await chamar<{ itens: typeof itens }>(`/api/processos/modelos/${modeloId}/pos-venda`, { method: 'PUT', body: { itens } });
      setItens(r.itens);
      setSujo(false);
      setEstado(tr('Pós-venda salvo.'));
    } catch (e) {
      setEstado(msg(e, tr('Não foi possível salvar.')));
    }
  };
  return (
    <fieldset className="pvm">
      <legend><HeartPulse size={14} /> {tr('Pós-venda (quando o processo termina)')}</legend>
      {itens.length === 0 && <p className="ng-nota">{tr('Nada agendado. Ex.: "Ligar para saber se ficou bom" em 7 dias; "Revisão" em 180 dias.')}</p>}
      {itens.map((x, i) => (
        <div key={i} className="pvm-item">
          <div className="pv-novo-linha">
            <select className="input" value={x.tipo} onChange={(e) => mudar(i, { tipo: e.target.value })} aria-label={tr('Tipo')}>
              {Object.entries(tipos).filter(([k]) => k !== 'renovacao').map(([k, v]) => <option key={k} value={k}>{tr(v)}</option>)}
            </select>
            <input className="input pv-novo-titulo" value={x.titulo} onChange={(e) => mudar(i, { titulo: e.target.value })} placeholder={tr('O que fazer')} aria-label={tr('O que fazer')} />
            <span className="pvm-dias">
              <input className="input" inputMode="numeric" value={String(x.dias)} onChange={(e) => mudar(i, { dias: Number(e.target.value.replace(/\D/g, '') || 0) })} aria-label={tr('Dias depois')} />
              {tr('dias depois')}
            </span>
            <button type="button" className="btn pp-icone" aria-label={tr('Tirar')} onClick={() => (setItens(itens.filter((_, n) => n !== i)), setSujo(true))}>
              <X size={14} />
            </button>
          </div>
          <input className="input" value={x.mensagem} onChange={(e) => mudar(i, { mensagem: e.target.value })} placeholder={tr('Mensagem pronta (use {primeiro_nome} e {processo})')} aria-label={tr('Mensagem pronta')} />
        </div>
      ))}
      <div className="pv-form-botoes">
        <button type="button" className="btn" onClick={() => (setItens([...itens, { tipo: 'retorno', titulo: '', dias: 7, mensagem: '' }]), setSujo(true))}>
          <Plus size={13} /> {tr('Tarefa de pós-venda')}
        </button>
        {sujo && <button type="button" className="btn btn-acao" onClick={salvar}>{tr('Salvar pós-venda')}</button>}
        {estado && <span className="ng-nota" role="status">{estado}</span>}
      </div>
    </fieldset>
  );
}
