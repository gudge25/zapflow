// Central de gestão (V2, Fase 6): as visões do dono e do gestor, e a pergunta em português.
// Todo número abre a lista de origem; cada item abre o processo ou o cliente (na unidade aberta).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, BarChart3, Briefcase, Building2, CalendarClock, CircleDollarSign, Clock3, FileSignature, Hourglass, HeartPulse, Layers, Lock, MessageSquareWarning, Percent, PiggyBank, RefreshCcw, Repeat, Search, ShieldAlert, Sparkles, Star, ThumbsDown, TrendingUp, Truck, UserX, Users, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Avatar, Distribuicao, Kpi, KpiGrade, Painel, Ranking, type Tom } from './ui/Kit';
import { chamar, reais } from '../lib/processos';
import { abrirUnidade } from '../lib/rede';
import { hm } from './Horas';
import { tr } from '../i18n';
import { nomePadrao } from '../lib/nomes-padrao';

type Ir = { tipo: 'processo' | 'cliente'; id: string; clienteId?: string } | null;
type Item = { ir: Ir; titulo: string; cliente?: string; responsavel?: string; texto: string; unidadeId?: string; unidade?: string };
type Visao = { numeros: Record<string, number | null>; listas: Record<string, Item[]> };
type Gargalo = { modelo: string; etapa: string; vezes: number; atrasos: number; travas: number; mediaDias: number; taxa: number | null; exemplos: Item[] };
type Central = {
  escopo: 'unidade' | 'rede';
  unidades: { id: string; nome: string; empresa: string; visoes: string[] }[];
  executiva: Record<string, number | null>;
  operacional?: Visao & { gargalos: Gargalo[] };
  equipes?: Visao & { pessoas: { id: string; nome: string; unidade?: string; abertas: number; andamento: number; atrasadas: number; travadas: number; processos: number; horasSemana: number; extrasSemana: number; itens: Item[] }[] };
  contratual?: Visao;
  financeira?: Visao & { porUnidade?: (Record<string, number | null> & { unidade: string })[] };
  qualidade?: Visao & { porResponsavel: { nome: string; unidade?: string; notaMedia: number | null; entregas: number; nps: number | null; respostasNps: number }[] };
  carteira?: Visao & { porVendedor: { nome: string; unidade?: string; lead: number; ativo: number; em_risco: number; inativo: number; perdido: number }[] };
};
type Aba = 'operacional' | 'contratual' | 'financeira' | 'equipes' | 'qualidade' | 'carteira';

const ABAS: { id: Aba; nome: string; Icon: typeof BarChart3 }[] = [
  { id: 'operacional', nome: tr('Operacional'), Icon: Briefcase },
  { id: 'contratual', nome: tr('Contratual'), Icon: FileSignature },
  { id: 'financeira', nome: tr('Financeira'), Icon: Wallet },
  { id: 'equipes', nome: tr('Equipes'), Icon: Users },
  { id: 'qualidade', nome: tr('Qualidade'), Icon: Star },
  { id: 'carteira', nome: tr('Carteira'), Icon: HeartPulse },
];
const msg = (e: unknown, p: string) => (e instanceof Error ? e.message : p);
const n = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toLocaleString('pt-BR'));
const pctTxt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}%`);

/** Abre um processo/cliente de outra unidade: entra nela e abre ao carregar (App lê 'zf-abrir-depois'). */
export function abrirEmOutraUnidade(unidadeId: string, ir: NonNullable<Ir>) {
  sessionStorage.setItem('zf-abrir-depois', JSON.stringify({ tipo: ir.tipo, id: ir.id }));
  void abrirUnidade(unidadeId, ir.tipo === 'processo' ? 'processos' : 'customers').catch(() => sessionStorage.removeItem('zf-abrir-depois'));
}

export function GestaoModule({ unidadeAtualId, multi, abrir, naCentral }: { unidadeAtualId: string | null; multi: boolean; abrir: (ir: NonNullable<Ir>) => void; naCentral?: { empresas: { id: string; nome: string }[] } }) {
  const [escopo, setEscopo] = useState<'unidade' | 'rede'>(naCentral ? 'rede' : 'unidade');
  const [empresa, setEmpresa] = useState('');
  const [resp, setResp] = useState('');
  const [c, setC] = useState<Central | null>(null);
  const [erro, setErro] = useState('');
  const [aba, setAba] = useState<Aba>('operacional');
  const [lista, setLista] = useState<{ titulo: string; itens: Item[] } | null>(null);

  const carregar = useCallback(async () => {
    try {
      const q = new URLSearchParams({ escopo, ...(resp ? { responsavel: resp } : {}), ...(empresa ? { empresa } : {}) });
      const r = await chamar<Central>(`/api/gestao?${q}`);
      setC(r);
      setErro('');
      if (!r[aba]) setAba((ABAS.find((a) => r[a.id]) || ABAS[0]).id);
    } catch (e) {
      setErro(msg(e, tr('Falha ao carregar a Central.')));
    }
  }, [escopo, resp, aba, empresa]);
  useEffect(() => {
    void carregar();
  }, [escopo, resp, empresa]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setLista(null), [aba, escopo, resp]);

  const pessoas = useMemo(() => (c?.equipes?.pessoas || []).filter((p) => p.id !== 'ninguem'), [c]);
  if (!c) return <div className="miolo"><p className="cab-vazio">{erro || tr('Montando a Central…')}</p></div>;
  const e = c.executiva;
  const abrirItem = (i: Item) => {
    if (!i.ir) return;
    if (i.unidadeId && i.unidadeId !== unidadeAtualId) return abrirEmOutraUnidade(i.unidadeId, i.ir);
    abrir(i.ir);
  };
  const Num = ({ rotulo, valor, tom, itens, titulo, dica, icon, pastel, destaque }: { rotulo: string; valor: string; tom?: string; itens?: Item[]; titulo?: string; dica?: string; icon?: LucideIcon; pastel?: boolean; destaque?: boolean }) => {
    if (valor === '0' && (tom === 'erro' || tom === 'alerta')) tom = '';
    const sel = Boolean(lista && titulo && lista.titulo === titulo);
    const t: Tom = tom === 'erro' ? 'erro' : tom === 'alerta' ? 'alerta' : tom === 'ok' ? 'ok' : (tom as Tom) || 'neutro';
    return (
      <Kpi
        icon={icon}
        tom={t}
        rotulo={rotulo.charAt(0).toUpperCase() + rotulo.slice(1)}
        valor={valor}
        pastel={pastel}
        destaque={destaque}
        sel={sel}
        title={dica || (itens ? tr('Ver de onde vem') : undefined)}
        onClick={itens ? () => setLista(sel ? null : { titulo: titulo || rotulo, itens: itens || [] }) : undefined}
      />
    );
  };

  const abasNav = (
    <div className="segmentado gst-abas" role="tablist" aria-label={tr('Visões')}>
      {ABAS.filter((a) => c[a.id]).map(({ id, nome, Icon }) => (
        <button key={id} type="button" role="tab" aria-selected={aba === id} className={aba === id ? 'active' : ''} onClick={() => setAba(id)}>
          <Icon size={14} /> {nome}
        </button>
      ))}
    </div>
  );

  return (
    <div className={`miolo gst ${naCentral ? 'is-central' : 'ci mz gst-ci'}`}>
      <div className="trk-toolbar gst-topo">
        {naCentral && abasNav}
        {naCentral && naCentral.empresas.length > 1 && (
          <label className="gst-resp">
            <span>{tr('Empresa')}</span>
            <select className="input" value={empresa} onChange={(ev) => setEmpresa(ev.target.value)}>
              <option value="">{tr('Todas')}</option>
              {naCentral.empresas.map((x) => <option key={x.id} value={x.id}>{nomePadrao(x.nome)}</option>)}
            </select>
          </label>
        )}
        {multi && !naCentral && (
          <div className="segmentado" role="tablist" aria-label={tr('Escopo')}>
            <button type="button" role="tab" aria-selected={escopo === 'unidade'} className={escopo === 'unidade' ? 'active' : ''} onClick={() => setEscopo('unidade')}>{tr('Esta unidade')}</button>
            <button type="button" role="tab" aria-selected={escopo === 'rede'} className={escopo === 'rede' ? 'active' : ''} onClick={() => setEscopo('rede')}>{tr('Todas as minhas unidades')}{c.escopo === 'rede' ? ` (${c.unidades.length})` : ''}</button>
          </div>
        )}
        {pessoas.length > 0 && (
          <label className="gst-resp">
            <span>{tr('Responsável')}</span>
            <select className="input" value={resp} onChange={(ev) => setResp(ev.target.value)}>
              <option value="">{tr('Todos')}</option>
              {pessoas.map((p) => <option key={`${p.unidade || ''}${p.id}`} value={p.id}>{p.nome}{p.unidade && c.escopo === 'rede' ? ` (${nomePadrao(p.unidade)})` : ''}</option>)}
            </select>
          </label>
        )}
      </div>

      <Pergunta escopo={escopo} unidadeAtualId={unidadeAtualId} abrir={abrir} compacta={Boolean(naCentral)} />

      {!naCentral && (
      <section className="gst-exec" aria-label={tr('Executiva')}>
        <KpiGrade min={200}>
        {c.escopo === 'rede' && <Num icon={Building2} rotulo={tr('unidade(s) em {{empresas}} empresa(s)', { empresas: e.empresas })} valor={n(e.unidades)} />}
        {e.processosAtivos !== undefined && <Num icon={Layers} rotulo={tr('processos ativos')} valor={n(e.processosAtivos)} />}
        {e.atrasados !== undefined && <Num icon={Clock3} rotulo={tr('atrasados')} valor={n(e.atrasados)} tom={e.atrasados ? 'erro' : undefined} itens={c.operacional?.listas.atrasados} titulo={tr('Atrasados')} />}
        {e.esperandoCliente !== undefined && <Num icon={Hourglass} rotulo={tr('esperando o cliente')} valor={n(e.esperandoCliente)} tom={e.esperandoCliente ? 'alerta' : ''} itens={c.operacional?.listas.esperandoCliente} titulo={tr('Esperando o cliente')} />}
        {e.contratadoCents !== undefined && <Num icon={FileSignature} rotulo={tr('contratado (vigente)')} valor={reais(e.contratadoCents || 0)} />}
        {e.recebidoMesCents !== undefined && <Num icon={CircleDollarSign} rotulo={tr('recebido no mês')} valor={reais(e.recebidoMesCents || 0)} />}
        {e.margemPct !== undefined && <Num icon={Percent} rotulo={tr('margem real')} valor={pctTxt(e.margemPct)} tom={e.margemPct !== null && (e.margemPct as number) < 20 ? 'alerta' : ''} itens={c.financeira?.listas.margens} titulo={tr('Margem por processo (menores primeiro)')} />}
        {e.nps !== undefined && <Num icon={Star} rotulo="NPS" valor={n(e.nps)} />}
        {e.clientesEmRisco !== undefined && <Num icon={HeartPulse} rotulo={tr('clientes em risco')} valor={n(e.clientesEmRisco)} tom={e.clientesEmRisco ? 'alerta' : ''} itens={c.carteira?.listas.emRisco} titulo={tr('Clientes em risco')} />}
        </KpiGrade>
      </section>
      )}

      {!naCentral && abasNav}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}

      {aba === 'operacional' && c.operacional && (() => {
        const o = c.operacional!;
        const nn = (k: string) => Number(o.numeros[k] || 0);
        const ver = (titulo: string, itens?: Item[]) => () => setLista(lista?.titulo === titulo ? null : { titulo, itens: itens || [] });
        return (
          <>
            <KpiGrade min={170}>
              <Num icon={Activity} rotulo={tr('Em dia')} valor={n(o.numeros.emDia)} />
              <Num icon={ShieldAlert} tom={nn('emRisco') ? 'alerta' : undefined} rotulo={tr('Em risco')} valor={n(o.numeros.emRisco)} itens={o.listas.emRisco} titulo={tr('Em risco')} />
              <Num icon={Clock3} tom={nn('atrasados') ? 'erro' : undefined} rotulo={tr('Atrasados')} valor={n(o.numeros.atrasados)} itens={o.listas.atrasados} titulo={tr('Atrasados')} />
              <Num icon={Lock} tom={nn('travados') ? 'erro' : undefined} rotulo={tr('Travados')} valor={n(o.numeros.travados)} itens={o.listas.travados} titulo={tr('Travados')} dica={tr('Travado por fornecedor, equipe ou outra dependência')} />
              <Num icon={Hourglass} rotulo={tr('Esperando o cliente')} valor={n(o.numeros.esperandoCliente)} itens={o.listas.esperandoCliente} titulo={tr('Esperando o cliente')} />
              <Num icon={Truck} rotulo={tr('Entregas em 7 dias')} valor={n(o.numeros.entregasSemana)} itens={o.listas.entregasSemana} titulo={tr('Entregas dos próximos 7 dias')} />
            </KpiGrade>
            <Lista lista={lista} abrir={abrirItem} unidadeAtualId={unidadeAtualId} />
            <div className="k-grade-paineis">
              <Painel icon={Activity} tom="escuro" titulo={tr('Saúde da operação')} sub={tr('Como estão os processos ativos agora')} span={1}>
                <Distribuicao
                  partes={[
                    { rotulo: tr('Em dia'), valor: nn('emDia'), tom: 'ok' },
                    { rotulo: tr('Em risco'), valor: nn('emRisco'), tom: 'alerta', onClick: ver(tr('Em risco'), o.listas.emRisco) },
                    { rotulo: tr('Atrasados'), valor: nn('atrasados'), tom: 'erro', onClick: ver(tr('Atrasados'), o.listas.atrasados) },
                    { rotulo: tr('Travados'), valor: nn('travados'), tom: 'roxo', onClick: ver(tr('Travados'), o.listas.travados) },
                  ]}
                />
                <p className="gst-saude">
                  {(() => {
                    const tot = nn('emDia') + nn('emRisco') + nn('atrasados') + nn('travados');
                    if (!tot) return tr('Nenhum processo ativo.');
                    const ok = Math.round((nn('emDia') / tot) * 100);
                    return <><strong>{ok}%</strong> {tr('dos processos estão no prazo.')}</>;
                  })()}
                </p>
              </Painel>
              <Painel icon={AlertTriangle} titulo={tr('Gargalos')} sub={tr('Onde o trabalho mais atrasa ou trava (180 dias)')} span={2}>
                {o.gargalos.length ? (
                  <Ranking
                    fmt={(v) => `${v}×`}
                    itens={o.gargalos.map((g) => ({
                      rotulo: <>{nomePadrao(g.etapa)}</>,
                      sub: `${g.modelo} · ${tr('{{count}} atraso(s)', { count: g.atrasos })}, ${tr('{{count}} trava(s)', { count: g.travas })}${g.mediaDias ? ` · ${tr('média {{dias}} dia(s)', { dias: String(g.mediaDias).replace('.', ',') })}` : ''}`,
                      valor: g.atrasos + g.travas,
                      cor: 'var(--tinta-1)',
                      onClick: () => setLista({ titulo: `${g.modelo} › ${nomePadrao(g.etapa)}`, itens: g.exemplos }),
                    }))}
                  />
                ) : (
                  <p className="cab-vazio">{tr('Nenhuma etapa atrasando ou travando nos últimos 180 dias.')}</p>
                )}
              </Painel>
            </div>
          </>
        );
      })()}

      {aba === 'contratual' && c.contratual && (
        <>
          <KpiGrade min={180}>
            <Num icon={FileSignature} rotulo={tr('contratos vigentes')} valor={n(c.contratual.numeros.vigentes)} />
            <Num icon={Activity} rotulo={tr('em execução')} valor={n(c.contratual.numeros.emExecucao)} />
            <Num icon={CalendarClock} rotulo={tr('vencendo (60 dias)')} valor={n(c.contratual.numeros.vencendo)} tom="alerta" itens={c.contratual.listas.vencendo} titulo={tr('Vencendo em 60 dias')} />
            <Num icon={RefreshCcw} rotulo={tr('renovações abertas')} valor={n(c.contratual.numeros.aRenovar)} itens={c.contratual.listas.aRenovar} titulo={tr('Renovações abertas')} />
            <Num icon={UserX} rotulo={tr('inadimplentes ({{valor}})', { valor: reais(c.contratual.numeros.inadimplenciaCents || 0) })} valor={n(c.contratual.numeros.inadimplentes)} tom="erro" itens={c.contratual.listas.inadimplentes} titulo={tr('Inadimplentes')} />
            <Num icon={Repeat} rotulo={tr('mudanças de escopo no mês')} valor={n(c.contratual.numeros.mudancasMes)} itens={c.contratual.listas.mudancas} titulo={tr('Negociações aceitas no mês')} />
          </KpiGrade>
          <Lista lista={lista} abrir={abrirItem} unidadeAtualId={unidadeAtualId} />
        </>
      )}

      {aba === 'financeira' && c.financeira && (
        <>
          <KpiGrade min={180}>
            <Num icon={FileSignature} destaque rotulo={tr('contratado (vigente)')} valor={reais(c.financeira.numeros.contratadoCents || 0)} />
            <Num icon={CircleDollarSign} rotulo={tr('recebido no mês')} valor={reais(c.financeira.numeros.recebidoMesCents || 0)} />
            <Num icon={PiggyBank} rotulo={tr('a receber')} valor={reais(c.financeira.numeros.aReceberCents || 0)} dica={tr('inclui {{valor}} esperando etapa', { valor: reais(c.financeira.numeros.planejadoCents || 0) })} />
            <Num icon={AlertTriangle} rotulo={tr('vencido')} valor={reais(c.financeira.numeros.vencidoCents || 0)} tom={c.financeira.numeros.vencidoCents ? 'erro' : ''} />
            <Num icon={TrendingUp} rotulo={tr('receita recorrente (MRR)')} valor={reais(c.financeira.numeros.mrrCents || 0)} />
            <Num icon={Percent} rotulo={tr('margem real (prevista {{pct}})', { pct: pctTxt(c.financeira.numeros.margemPrevistaPct) })} valor={pctTxt(c.financeira.numeros.margemPct)} itens={c.financeira.listas.margens} titulo={tr('Margem por processo (menores primeiro)')} />
            <Num icon={Truck} rotulo={tr('fornecedores com atraso')} valor={n(c.financeira.listas.fornecedores?.length)} tom={c.financeira.listas.fornecedores?.length ? 'alerta' : ''} itens={c.financeira.listas.fornecedores} titulo={tr('Fornecedores que mais atrasam (180 dias)')} />
          </KpiGrade>
          <Lista lista={lista} abrir={abrirItem} unidadeAtualId={unidadeAtualId} />
          {c.escopo === 'rede' && c.financeira.porUnidade && c.financeira.porUnidade.length > 1 && (
            <section className="k-painel">
              <h3>{tr('Por unidade')}</h3>
              <table className="k-tabela">
                <thead><tr><th>{tr('Unidade')}</th><th>{tr('Contratado')}</th><th>{tr('Recebido no mês')}</th><th>{tr('Vencido')}</th><th>{tr('MRR')}</th><th>{tr('Margem')}</th></tr></thead>
                <tbody>
                  {c.financeira.porUnidade.map((u) => (
                    <tr key={u.unidade}><td>{nomePadrao(u.unidade)}</td><td>{reais(u.contratadoCents || 0)}</td><td>{reais(u.recebidoMesCents || 0)}</td><td>{reais(u.vencidoCents || 0)}</td><td>{reais(u.mrrCents || 0)}</td><td>{pctTxt(u.margemPct)}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}

      {aba === 'equipes' && c.equipes && (
        <>
          <KpiGrade min={180}>
            <Num icon={Users} rotulo={tr('pessoas com etapa aberta')} valor={n(c.equipes.numeros.pessoas)} />
            <Num icon={Clock3} rotulo={tr('com atraso')} valor={n(c.equipes.numeros.comAtraso)} tom={c.equipes.numeros.comAtraso ? 'erro' : 'ok'} />
            <Num icon={UserX} rotulo={tr('etapas sem responsável')} valor={n(c.equipes.numeros.semResponsavel)} tom={c.equipes.numeros.semResponsavel ? 'alerta' : ''} />
            <Num icon={Clock3} rotulo={tr('horas na semana ({{extras}} extras)', { extras: hm(Number(c.equipes.numeros.extrasSemana || 0)) })} valor={hm(Number(c.equipes.numeros.horasSemana || 0))} tom={c.equipes.numeros.extrasSemana ? 'alerta' : ''} />
            <Num icon={CalendarClock} rotulo={tr('reuniões hoje')} valor={n(c.equipes.numeros.reunioesHoje)} itens={c.equipes.listas.agendaHoje} titulo={tr('Agenda de hoje')} />
          </KpiGrade>
          <Lista lista={lista} abrir={abrirItem} unidadeAtualId={unidadeAtualId} />
          <section className="k-painel">
            <h3><Users size={16} /> {tr('Carga por pessoa')}</h3>
            {c.equipes.pessoas.length ? (
              <table className="k-tabela">
                <thead><tr><th>{tr('Pessoa')}</th><th>{tr('Etapas abertas')}</th><th>{tr('Em andamento')}</th><th>{tr('Atrasadas')}</th><th>{tr('Travadas')}</th><th>{tr('Processos')}</th><th>{tr('Horas na semana')}</th><th>{tr('Extras')}</th></tr></thead>
                <tbody>
                  {c.equipes.pessoas.map((p) => (
                    <tr key={`${p.unidade || ''}${p.id}`} className="is-clic" onClick={() => setLista({ titulo: p.nome, itens: p.itens })}>
                      <td><span className="k-pessoa"><Avatar nome={p.nome} tamanho={30} /><span><strong>{p.nome}</strong>{p.unidade && c.escopo === 'rede' ? <small>{nomePadrao(p.unidade)}</small> : null}</span></span></td>
                      <td>
                        <span className="k-mini" aria-hidden><i style={{ width: `${Math.min(100, p.abertas * 10)}%` }} /></span> {p.abertas}
                      </td>
                      <td>{p.andamento}</td>
                      <td className={p.atrasadas ? 'gst-erro' : ''}>{p.atrasadas}</td>
                      <td>{p.travadas}</td>
                      <td>{p.processos}</td>
                      <td>{p.horasSemana ? hm(p.horasSemana) : '—'}</td>
                      <td className={p.extrasSemana ? 'gst-alerta' : ''}>{p.extrasSemana ? hm(p.extrasSemana) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="cab-vazio">{tr('Ninguém com etapa aberta.')}</p>
            )}
          </section>
        </>
      )}

      {aba === 'qualidade' && c.qualidade && (
        <>
          <KpiGrade min={180}>
            <Num icon={Star} rotulo={tr('nota média das entregas')} valor={n(c.qualidade.numeros.notaMedia)} />
            <Num icon={TrendingUp} rotulo={tr('NPS ({{count}} resposta(s))', { count: n(c.qualidade.numeros.npsN) })} valor={n(c.qualidade.numeros.nps)} />
            <Num icon={ThumbsDown} rotulo={tr('notas baixas (≤ 6)')} valor={n(c.qualidade.listas.notasBaixas?.length)} tom={c.qualidade.listas.notasBaixas?.length ? 'erro' : 'ok'} itens={c.qualidade.listas.notasBaixas} titulo={tr('Notas baixas')} />
            <Num icon={Repeat} rotulo={tr('pedidos de ajuste ({{n}} por processo)', { n: n(c.qualidade.numeros.ajustesPorProcesso) })} valor={n(c.qualidade.numeros.ajustes)} itens={c.qualidade.listas.retrabalho} titulo={tr('Retrabalho por processo')} />
          </KpiGrade>
          <Lista lista={lista} abrir={abrirItem} unidadeAtualId={unidadeAtualId} />
          {c.qualidade.porResponsavel.length > 0 && (
            <section className="k-painel">
              <h3>{tr('Por responsável (180 dias)')}</h3>
              <table className="k-tabela">
                <thead><tr><th>{tr('Responsável')}</th><th>{tr('Nota média')}</th><th>{tr('Entregas avaliadas')}</th><th>NPS</th></tr></thead>
                <tbody>{c.qualidade.porResponsavel.map((p) => <tr key={`${p.unidade || ''}${p.nome}`}><td>{p.nome}{p.unidade && c.escopo === 'rede' ? <small> · {nomePadrao(p.unidade)}</small> : null}</td><td>{n(p.notaMedia)}</td><td>{p.entregas}</td><td>{p.nps === null ? '—' : `${p.nps} (${p.respostasNps})`}</td></tr>)}</tbody>
              </table>
            </section>
          )}
        </>
      )}

      {aba === 'carteira' && c.carteira && (
        <>
          <KpiGrade min={180}>
            <Num icon={HeartPulse} rotulo={tr('ativos')} valor={n(c.carteira.numeros.ativo)} />
            <Num icon={ShieldAlert} rotulo={tr('em risco')} valor={n(c.carteira.numeros.em_risco)} tom="alerta" itens={c.carteira.listas.emRisco} titulo={tr('Clientes em risco')} />
            <Num icon={Clock3} tom="neutro" rotulo={tr('inativos')} valor={n(c.carteira.numeros.inativo)} />
            <Num icon={UserX} rotulo={tr('perdidos')} valor={n(c.carteira.numeros.perdido)} tom="erro" />
            <Num icon={MessageSquareWarning} rotulo={tr('pós-venda atrasado')} valor={n(c.carteira.numeros.posVendaAtrasado)} tom={c.carteira.numeros.posVendaAtrasado ? 'erro' : ''} itens={c.carteira.listas.posVendaAtrasado} titulo={tr('Pós-venda atrasado')} />
            <Num icon={FileSignature} rotulo={tr('propostas no mês ({{n}} aceitas)', { n: n(c.carteira.numeros.aceitasMes) })} valor={n(c.carteira.numeros.propostasMes)} />
          </KpiGrade>
          <Lista lista={lista} abrir={abrirItem} unidadeAtualId={unidadeAtualId} />
          <section className="k-painel">
            <h3>{tr('Por vendedor')}</h3>
            <table className="k-tabela">
              <thead><tr><th>{tr('Vendedor')}</th><th>{tr('Ativos')}</th><th>{tr('Em risco')}</th><th>{tr('Inativos')}</th><th>{tr('Perdidos')}</th><th>{tr('Leads')}</th></tr></thead>
              <tbody>{c.carteira.porVendedor.map((v) => <tr key={`${v.unidade || ''}${v.nome}`}><td>{v.nome}{v.unidade && c.escopo === 'rede' ? <small> · {nomePadrao(v.unidade)}</small> : null}</td><td>{v.ativo}</td><td className={v.em_risco ? 'gst-alerta' : ''}>{v.em_risco}</td><td>{v.inativo}</td><td>{v.perdido}</td><td>{v.lead}</td></tr>)}</tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}

function Lista({ lista, abrir, unidadeAtualId }: { lista: { titulo: string; itens: Item[] } | null; abrir: (i: Item) => void; unidadeAtualId: string | null }) {
  if (!lista) return <p className="gst-dica">{tr('Clique num número para ver de onde ele vem.')}</p>;
  return (
    <section className="cab-bloco gst-lista" aria-label={lista.titulo}>
      <h3><Search size={15} /> {lista.titulo} ({lista.itens.length})</h3>
      {lista.itens.length ? (
        <ul>
          {lista.itens.map((i, k) => {
            const fora = Boolean(i.unidadeId && i.unidadeId !== unidadeAtualId);
            return (
              <li key={k}>
                <button type="button" disabled={!i.ir} onClick={() => abrir(i)} title={fora ? (i.unidade ? tr('Entrar na unidade {{unidade}} e abrir', { unidade: nomePadrao(i.unidade) }) : tr('Entrar na unidade e abrir')) : i.ir ? (i.ir.tipo === 'processo' ? tr('Abrir processo') : tr('Abrir cliente')) : ''}>
                  <strong>{i.titulo}</strong>
                  <span>
                    {[i.cliente, i.texto, i.responsavel && tr('resp.: {{nome}}', { nome: i.responsavel }), nomePadrao(i.unidade)].filter(Boolean).join(' · ')}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="cab-vazio">{tr('Nada aqui.')}</p>
      )}
    </section>
  );
}

/** Texto com [[tipo:id]] ou [[tipo:id@unidade]] → links que abrem a origem. Negrito com **. */
export function TextoComOrigens({ texto, abrir, unidadeAtualId }: { texto: string; abrir: (ir: NonNullable<Ir>) => void; unidadeAtualId: string | null }) {
  return (
    <div className="gst-resposta">
      {texto.split('\n').map((linha, i) => (
        <p key={i}>
          {linha.split(/(\[\[(?:processo|cliente):[^\]]+\]\]|\*\*[^*]+\*\*)/g).map((parte, j) => {
            const m = parte.match(/^\[\[(processo|cliente):([^@\]]+)(?:@([^\]]+))?\]\]$/);
            if (m) {
              const fora = Boolean(m[3] && m[3] !== unidadeAtualId);
              const ir = { tipo: m[1] as 'processo' | 'cliente', id: m[2] };
              return (
                <button key={j} type="button" className="gst-origem" title={fora ? tr('Entrar na outra unidade e abrir') : tr('Abrir a origem')} onClick={() => (fora ? abrirEmOutraUnidade(m[3], ir) : abrir(ir))}>
                  {m[1] === 'processo' ? tr('abrir processo') : tr('abrir cliente')}
                </button>
              );
            }
            if (/^\*\*[^*]+\*\*$/.test(parte)) return <strong key={j}>{parte.slice(2, -2)}</strong>;
            return <React.Fragment key={j}>{parte}</React.Fragment>;
          })}
        </p>
      ))}
    </div>
  );
}

function Pergunta({ escopo, unidadeAtualId, abrir, compacta }: { escopo: 'unidade' | 'rede'; unidadeAtualId: string | null; abrir: (ir: NonNullable<Ir>) => void; compacta?: boolean }) {
  const [q, setQ] = useState('');
  const [r, setR] = useState<{ resposta: string; fonte: string; aviso: string | null } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const perguntar = async (texto = q) => {
    if (!texto.trim()) return;
    setOcupado(true);
    setErro('');
    try {
      setR(await chamar('/api/gestao/perguntar', { method: 'POST', body: { pergunta: texto, escopo } }));
    } catch (e) {
      setErro(msg(e, tr('Não foi possível responder.')));
    } finally {
      setOcupado(false);
    }
  };
  // As sugestões vão para a Central em português; na tela aparecem no idioma escolhido.
  const sugestoes = ['O que está travando?', 'Quem está atrasado?', 'Como está a margem?', 'Quais contratos vencem?', 'Quais clientes estão em risco?'];
  return (
    <section className={`cab-bloco gst-pergunta ${compacta ? 'is-compacta' : ''}`} aria-label={tr('Perguntar à Central')}>
      <form
        className="gst-pergunta-linha"
        onSubmit={(ev) => {
          ev.preventDefault();
          void perguntar();
        }}
      >
        <Sparkles size={16} aria-hidden />
        <input className="input" value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={compacta ? tr('Pergunte à IA: o que está travando? quem está atrasado? como está a margem?') : tr('Pergunte em português: o que está travando a operação?')} aria-label={tr('Pergunta')} maxLength={500} />
        <button type="submit" className="btn btn-acao" disabled={ocupado || !q.trim()}>{ocupado ? tr('Pensando…') : tr('Perguntar')}</button>
      </form>
      {!r && !compacta && (
        <div className="gst-sugestoes">
          {sugestoes.map((s) => <button key={s} type="button" className="btn btn-quieto" onClick={() => (setQ(tr(s)), void perguntar(s))}>{tr(s)}</button>)}
        </div>
      )}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {r && (
        <>
          <TextoComOrigens texto={r.resposta} abrir={abrir} unidadeAtualId={unidadeAtualId} />
          <p className="gst-fonte">{r.fonte === 'ia' ? tr('Respondido pela IA com os dados da Central.') : r.aviso || tr('Respondido pelas regras.')} <button type="button" className="cart-link" onClick={() => setR(null)}>{tr('Limpar')}</button></p>
        </>
      )}
    </section>
  );
}
