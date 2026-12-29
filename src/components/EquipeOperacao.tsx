// Operação da equipe (V2): o calendário da equipe (reunião, treinamento, folga, plantão) e o
// mural de avisos com "li e estou ciente". Vale para a unidade, a empresa ou a rede.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Archive, Building2, CalendarDays, MapPin, CalendarRange, Check, Clock3, Coffee, GraduationCap, Rows3, Users, ChevronLeft, ChevronRight, Megaphone, Pin, Plus, X } from 'lucide-react';
import { chamar } from '../lib/processos';
import { Avatar, Avatares, Kpi, KpiGrade } from './ui/Kit';
import { tr, dateLocale } from '../i18n';
import { nomePadrao } from '../lib/nomes-padrao';

type Escopo = { escopo: 'unidade' | 'empresa' | 'rede'; alvoId: string; nome: string; gerencia: boolean };
type Contexto = { tipos: Record<string, { nome: string; cor: string }>; escopos: Escopo[]; pessoas: { id: string; nome: string }[] };
type Evento = {
  id: string;
  tipo: string;
  tipoNome: string;
  cor: string;
  escopo: string;
  onde: string;
  titulo: string;
  descricao: string;
  local: string;
  inicio: string;
  fim: string;
  diaInteiro: boolean;
  criadoPor: string;
  meu: boolean;
  cancelado: { em: string; motivo: string } | null;
  minhaResposta: string | null;
  pessoas: { id: string; nome: string; resposta: string }[];
  podeCancelar: boolean;
};
type Conflito = { userId: string; nome: string; titulo: string; tipo: string; inicio: string; fim: string };
type Post = {
  id: string;
  onde: string;
  titulo: string;
  texto: string;
  fixado: boolean;
  pedeCiencia: boolean;
  autor: string;
  criadoEm: string;
  expiraEm: string | null;
  lido: boolean;
  ciente: boolean;
  podeGerir: boolean;
  leitura?: { total: number; feitos: number; faltam: string[] };
};

const msg = (e: unknown, p = tr('Não deu certo.')) => (e instanceof Error ? e.message : p);
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const segunda = (d: Date) => {
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};
const hora = (s: string) => new Date(s).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
const DIAS = [tr('seg'), tr('ter'), tr('qua'), tr('qui'), tr('sex'), tr('sáb'), tr('dom')];
const RESP: Record<string, string> = { vou: tr('vai'), nao_vou: tr('não vai'), talvez: tr('talvez'), pendente: tr('não respondeu') };
const nomeUnidade = (n: string) => (/^unidade\b/i.test(n) ? nomePadrao(n) : tr('Unidade {{nome}}', { nome: n }));
// Nomes que o servidor manda prontos: tipos de evento, “Toda a rede”, e o lugar do evento/aviso.
const FIXOS = new Set(['Reunião', 'Treinamento', 'Plantão', 'Folga', 'Outro', 'Toda a rede', 'Rede', 'Empresa', 'Unidade']);
const nomeFixo = (n: string) => (FIXOS.has(n) ? tr(n) : nomePadrao(n));
const iniciais = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');

export function EquipeOperacao({ onToast }: { onToast?: (m: string) => void }) {
  const [aba, setAba] = useState<'calendario' | 'mural'>(() => (sessionStorage.getItem('zf-equipe-aba') === 'mural' ? 'mural' : 'calendario'));
  const [ctx, setCtx] = useState<Contexto | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    chamar<Contexto>('/api/equipe/contexto').then(setCtx, (e) => setErro(msg(e, tr('Falha ao carregar.'))));
  }, []);
  const trocar = (a: 'calendario' | 'mural') => {
    sessionStorage.setItem('zf-equipe-aba', a);
    setAba(a);
  };
  if (!ctx) return <p className="cab-vazio">{erro || tr('Carregando…')}</p>;
  return (
    <div className="eqo">
      <div className="segmentado eqo-abas" role="tablist" aria-label={tr('Equipe')}>
        <button type="button" role="tab" aria-selected={aba === 'calendario'} className={aba === 'calendario' ? 'active' : ''} onClick={() => trocar('calendario')}><CalendarDays size={14} /> {tr('Calendário da equipe')}</button>
        <button type="button" role="tab" aria-selected={aba === 'mural'} className={aba === 'mural' ? 'active' : ''} onClick={() => trocar('mural')}><Megaphone size={14} /> {tr('Mural')}</button>
      </div>
      {aba === 'calendario' ? <Calendario ctx={ctx} onToast={onToast} /> : <Mural ctx={ctx} onToast={onToast} />}
    </div>
  );
}

// ─── Calendário ─────────────────────────────────────────────────────────────

function Calendario({ ctx, onToast }: { ctx: Contexto; onToast?: (m: string) => void }) {
  const [inicio, setInicio] = useState(() => segunda(new Date()));
  const [so, setSo] = useState<'tudo' | 'meus'>('tudo');
  const [visao, setVisaoCru] = useState<'semana' | 'escala'>(() => (sessionStorage.getItem('zf-eqc-visao') as 'semana' | 'escala') || 'semana');
  const setVisao = (v: 'semana' | 'escala') => (sessionStorage.setItem('zf-eqc-visao', v), setVisaoCru(v));
  const [dados, setDados] = useState<{ eventos: Evento[]; feriados: string[] } | null>(null);
  const [erro, setErro] = useState('');
  const [novo, setNovo] = useState<string | null>(null);
  const [aberto, setAberto] = useState<Evento | null>(null);
  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(inicio.getTime() + i * 86400000)), [inicio]);
  const hoje = iso(new Date());

  const carregar = useCallback(async () => {
    const de = new Date(`${iso(dias[0])}T00:00:00`).toISOString();
    const ate = new Date(`${iso(dias[6])}T23:59:59`).toISOString();
    try {
      setDados(await chamar(`/api/equipe/agenda?de=${encodeURIComponent(de)}&ate=${encodeURIComponent(ate)}&so=${so}`));
      setErro('');
    } catch (e) {
      setErro(msg(e));
    }
  }, [dias, so]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const doDia = (d: Date) => {
    const a = new Date(`${iso(d)}T00:00:00`).getTime();
    const b = a + 86400000;
    return (dados?.eventos || []).filter((e) => Date.parse(e.inicio) < b && Date.parse(e.fim) > a).sort((x, y) => Number(y.diaInteiro) - Number(x.diaInteiro) || x.inicio.localeCompare(y.inicio));
  };
  const pendentes = (dados?.eventos || []).filter((e) => e.minhaResposta === 'pendente' && !e.cancelado);
  const ativos = (dados?.eventos || []).filter((e) => !e.cancelado);
  const minutosReuniao = ativos.filter((e) => !e.diaInteiro && (e.tipo === 'reuniao' || e.tipo === 'treinamento')).reduce((a, e) => a + (Date.parse(e.fim) - Date.parse(e.inicio)) / 60000 * Math.max(1, e.pessoas.length), 0);
  const folgas = ativos.filter((e) => e.tipo === 'folga').reduce((a, e) => a + e.pessoas.length, 0);
  const treinos = ativos.filter((e) => e.tipo === 'treinamento').length;
  const titulo = `${dias[0].toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' })} – ${dias[6].toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' })}`;

  return (
    <div className="eqc">
      <div className="eqc-topo">
        <div className="eqc-nav">
          <button type="button" className="btn btn-quieto" aria-label={tr('Semana anterior')} onClick={() => setInicio(new Date(inicio.getTime() - 7 * 86400000))}><ChevronLeft size={16} /></button>
          <button type="button" className="btn btn-quieto" onClick={() => setInicio(segunda(new Date()))}>{tr('Hoje')}</button>
          <button type="button" className="btn btn-quieto" aria-label={tr('Próxima semana')} onClick={() => setInicio(new Date(inicio.getTime() + 7 * 86400000))}><ChevronRight size={16} /></button>
          <h3>{titulo}</h3>
        </div>
        <div className="eqc-acoes">
          <div className="segmentado" role="tablist" aria-label={tr('Visão')}>
            <button type="button" role="tab" aria-selected={visao === 'semana'} className={visao === 'semana' ? 'active' : ''} onClick={() => setVisao('semana')}><CalendarRange size={14} /> {tr('Semana')}</button>
            <button type="button" role="tab" aria-selected={visao === 'escala'} className={visao === 'escala' ? 'active' : ''} onClick={() => setVisao('escala')}><Rows3 size={14} /> {tr('Escala')}</button>
          </div>
          <div className="segmentado" role="tablist" aria-label={tr('Mostrar')}>
            <button type="button" role="tab" aria-selected={so === 'tudo'} className={so === 'tudo' ? 'active' : ''} onClick={() => setSo('tudo')}>{tr('Toda a equipe')}</button>
            <button type="button" role="tab" aria-selected={so === 'meus'} className={so === 'meus' ? 'active' : ''} onClick={() => setSo('meus')}>{tr('Só os meus')}</button>
          </div>
          <button type="button" className="btn btn-acao" onClick={() => setNovo(iso(new Date()))}><Plus size={14} /> {tr('Marcar')}</button>
        </div>
      </div>
      <KpiGrade>
        <Kpi icon={CalendarDays} rotulo={tr('Compromissos na semana')} valor={ativos.length} sub={tr('{{count}} reunião(ões)', { count: ativos.filter((e) => e.tipo === 'reuniao').length })} />
        <Kpi icon={Clock3} rotulo={tr('Horas de reunião (somando pessoas)')} valor={`${Math.round(minutosReuniao / 60)}h`} />
        <Kpi icon={GraduationCap} rotulo={tr('Treinamentos')} valor={treinos} />
        <Kpi icon={Coffee} rotulo={tr('Folgas e férias')} valor={folgas} sub={tr('pessoa(s)-dia na semana')} />
        <Kpi icon={AlertTriangle} tom={pendentes.length ? 'alerta' : 'neutro'} rotulo={tr('Esperando sua resposta')} valor={pendentes.length} />
      </KpiGrade>
      <div className="eqc-legenda">
        {Object.entries(ctx.tipos).map(([id, t]) => (
          <span key={id}><i style={{ background: t.cor }} aria-hidden /> {nomeFixo(t.nome)}</span>
        ))}
      </div>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {pendentes.length > 0 && (
        <div className="eqc-pendentes" role="status">
          <AlertTriangle size={15} /> {tr('Você foi chamado para {{count}} evento(s) e ainda não respondeu.', { count: pendentes.length })}
          {pendentes.slice(0, 3).map((e) => <button key={e.id} type="button" className="pp-link" onClick={() => setAberto(e)}>{e.titulo}</button>)}
        </div>
      )}
      {visao === 'escala' ? (
        <Escala dias={dias} hoje={hoje} pessoas={ctx.pessoas} eventos={ativos} feriados={dados?.feriados || []} abrir={setAberto} />
      ) : (
      <div className="eqc-semana">
        {dias.map((d, i) => {
          const s = iso(d);
          const feriado = dados?.feriados.includes(s);
          return (
            <div key={s} className={`eqc-dia${s === hoje ? ' hoje' : ''}${i >= 5 ? ' fds' : ''}`}>
              <button type="button" className="eqc-dia-topo" onClick={() => setNovo(s)} title={tr('Marcar neste dia')}>
                <span>{DIAS[i]}</span>
                <strong className="num">{d.getDate()}</strong>
                {feriado && <em>{tr('feriado')}</em>}
              </button>
              <div className="eqc-eventos">
                {doDia(d).map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    className={`eqc-ev${e.cancelado ? ' cancelado' : ''}${e.minhaResposta === 'pendente' ? ' pendente' : ''}${e.minhaResposta === 'nao_vou' ? ' recusado' : ''}`}
                    style={{ ['--ev' as string]: e.cor }}
                    onClick={() => setAberto(e)}
                  >
                    <small>{e.diaInteiro ? nomeFixo(e.tipoNome) : `${hora(e.inicio)}–${hora(e.fim)}`}</small>
                    <strong>{e.titulo}</strong>
                    {e.local && <small className="eqc-ev-local">{e.local}</small>}
                    {e.pessoas.length > 0 && <Avatares nomes={e.pessoas.map((p) => p.nome)} max={3} tamanho={22} />}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      )}
      {novo && (
        <NovoEvento
          ctx={ctx}
          dia={novo}
          onFechar={() => setNovo(null)}
          onCriado={(conflitos) => {
            setNovo(null);
            onToast?.(conflitos.length ? tr('Marcado. Atenção: {{count}} conflito(s) de horário.', { count: conflitos.length }) : tr('Marcado. Quem foi chamado recebeu o aviso.'));
            void carregar();
          }}
        />
      )}
      {aberto && (
        <DetalheEvento
          e={aberto}
          onFechar={() => setAberto(null)}
          onMudou={(ev) => {
            setAberto(ev);
            void carregar();
          }}
        />
      )}
    </div>
  );
}

function Escala({ dias, hoje, pessoas, eventos, feriados, abrir }: { dias: Date[]; hoje: string; pessoas: { id: string; nome: string }[]; eventos: Evento[]; feriados: string[]; abrir: (e: Evento) => void }) {
  const doDia = (pid: string, d: Date) => {
    const a = new Date(`${iso(d)}T00:00:00`).getTime();
    const b = a + 86400000;
    return eventos.filter((e) => e.pessoas.some((p) => p.id === pid) && Date.parse(e.inicio) < b && Date.parse(e.fim) > a).sort((x, y) => x.inicio.localeCompare(y.inicio));
  };
  const minutos = (pid: string) => eventos.filter((e) => !e.diaInteiro && e.pessoas.some((p) => p.id === pid)).reduce((t, e) => t + (Date.parse(e.fim) - Date.parse(e.inicio)) / 60000, 0);
  if (!pessoas.length) return <p className="cab-vazio">{tr('Ninguém na equipe ainda.')}</p>;
  return (
    <div className="eqc-escala" role="table" aria-label={tr('Escala da equipe')}>
      <div className="eqc-esc-linha is-cab" role="row">
        <span role="columnheader"><Users size={14} /> {tr('Pessoa')}</span>
        {dias.map((d, i) => (
          <span key={i} role="columnheader" className={`${iso(d) === hoje ? 'hoje' : ''}${feriados.includes(iso(d)) ? ' feriado' : ''}`}>
            <small>{DIAS[i]}</small>
            <b className="num">{d.getDate()}</b>
          </span>
        ))}
      </div>
      {pessoas.map((p) => (
        <div key={p.id} className="eqc-esc-linha" role="row">
          <span role="rowheader" className="eqc-esc-pessoa">
            <Avatar nome={p.nome} tamanho={32} />
            <span>
              <strong>{p.nome}</strong>
              <small>{tr('{{horas}}h em compromissos', { horas: Math.round(minutos(p.id) / 60 * 10) / 10 })}</small>
            </span>
          </span>
          {dias.map((d, i) => {
            const evs = doDia(p.id, d);
            const folga = evs.find((e) => e.tipo === 'folga');
            return (
              <span key={i} role="cell" className={`eqc-esc-cel${iso(d) === hoje ? ' hoje' : ''}${i >= 5 ? ' fds' : ''}`}>
                {folga ? (
                  <button type="button" className="eqc-esc-folga" onClick={() => abrir(folga)}>{folga.titulo || tr('Folga')}</button>
                ) : evs.length ? (
                  evs.slice(0, 3).map((e) => (
                    <button key={e.id} type="button" className="eqc-esc-ev" style={{ ['--ev' as string]: e.cor }} onClick={() => abrir(e)} title={e.titulo}>
                      <small>{e.diaInteiro ? tr('dia todo') : hora(e.inicio)}</small>
                      <span>{e.titulo}</span>
                    </button>
                  ))
                ) : (
                  <i className="eqc-esc-livre">{tr('livre')}</i>
                )}
                {evs.length > 3 && !folga && <em className="eqc-esc-mais">+{evs.length - 3}</em>}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function NovoEvento({ ctx, dia, onFechar, onCriado }: { ctx: Contexto; dia: string; onFechar: () => void; onCriado: (c: Conflito[]) => void }) {
  const podeGerirAlgum = ctx.escopos.some((e) => e.gerencia);
  const [f, setF] = useState({ tipo: 'reuniao', titulo: '', dia, de: '09:00', ate: '10:00', diaInteiro: false, local: '', descricao: '', escopo: 'unidade', pessoas: [] as string[] });
  const [conflitos, setConflitos] = useState<Conflito[]>([]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const deGestor = f.tipo === 'folga' || f.tipo === 'plantao';
  const escopos = ctx.escopos.filter((e) => e.escopo === 'unidade' ? !deGestor || e.gerencia : e.gerencia);
  const esc = escopos.find((e) => e.escopo === f.escopo) || escopos[0];
  const corpo = () => ({
    tipo: f.tipo,
    titulo: f.titulo,
    escopo: esc?.escopo,
    alvoId: esc?.alvoId,
    diaInteiro: f.diaInteiro || deGestor,
    inicio: f.diaInteiro || deGestor ? f.dia : new Date(`${f.dia}T${f.de}:00`).toISOString(),
    fim: f.diaInteiro || deGestor ? f.dia : new Date(`${f.dia}T${f.ate}:00`).toISOString(),
    local: f.local,
    descricao: f.descricao,
    pessoas: f.pessoas,
  });
  // Confere o horário de quem foi chamado enquanto a pessoa preenche.
  useEffect(() => {
    if (!esc) return;
    const t = window.setTimeout(() => {
      chamar<{ conflitos: Conflito[] }>('/api/equipe/eventos/conflitos', { method: 'POST', body: corpo() }).then((r) => setConflitos(r.conflitos), () => setConflitos([]));
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, esc?.alvoId]);
  const salvar = async () => {
    setSalvando(true);
    setErro('');
    try {
      const r = await chamar<{ conflitos: Conflito[] }>('/api/equipe/eventos', { method: 'POST', body: corpo() });
      onCriado(r.conflitos);
    } catch (e) {
      setErro(msg(e));
    } finally {
      setSalvando(false);
    }
  };
  const tipos = Object.entries(ctx.tipos).filter(([id]) => podeGerirAlgum || (id !== 'folga' && id !== 'plantao'));
  return (
    <div className="pp-fundo" role="presentation" onClick={onFechar}>
      <div className="pp-painel eqc-form" role="dialog" aria-modal="true" aria-labelledby="eqc-novo" onClick={(e) => e.stopPropagation()}>
        <div className="pp-topo">
          <h3 id="eqc-novo">{tr('Marcar na agenda da equipe')}</h3>
          <button type="button" className="btn btn-quieto" aria-label={tr('Fechar')} onClick={onFechar}><X size={16} /></button>
        </div>
        <div className="eqc-tipos" role="radiogroup" aria-label={tr('Tipo')}>
          {tipos.map(([id, t]) => (
            <button key={id} type="button" role="radio" aria-checked={f.tipo === id} className={f.tipo === id ? 'ativo' : ''} style={{ ['--ev' as string]: t.cor }} onClick={() => setF({ ...f, tipo: id })}>{nomeFixo(t.nome)}</button>
          ))}
        </div>
        <label className="eqc-campo"><span>{tr('Título')}</span><input className="input" value={f.titulo} placeholder={nomeFixo(ctx.tipos[f.tipo]?.nome || '')} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></label>
        <div className="eqc-linha">
          <label className="eqc-campo"><span>{tr('Dia')}</span><input className="input" type="date" value={f.dia} onChange={(e) => setF({ ...f, dia: e.target.value })} /></label>
          {!deGestor && !f.diaInteiro && (
            <>
              <label className="eqc-campo"><span>{tr('De')}</span><input className="input" type="time" value={f.de} onChange={(e) => setF({ ...f, de: e.target.value })} /></label>
              <label className="eqc-campo"><span>{tr('Até')}</span><input className="input" type="time" value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} /></label>
            </>
          )}
          {!deGestor && <label className="pp-check"><input type="checkbox" checked={f.diaInteiro} onChange={(e) => setF({ ...f, diaInteiro: e.target.checked })} /> {tr('dia inteiro')}</label>}
        </div>
        {escopos.length > 1 && (
          <label className="eqc-campo">
            <span>{tr('Para')}</span>
            <select className="input" value={esc?.escopo} onChange={(e) => setF({ ...f, escopo: e.target.value })}>
              {escopos.map((e) => <option key={e.escopo} value={e.escopo}>{e.escopo === 'unidade' ? nomeUnidade(e.nome) : e.escopo === 'empresa' ? tr('Empresa {{nome}}', { nome: nomePadrao(e.nome) }) : nomeFixo(e.nome)}</option>)}
            </select>
          </label>
        )}
        <div className="eqc-campo">
          <span>{deGestor ? (f.tipo === 'folga' ? tr('De quem é a folga') : tr('De quem é o plantão')) : tr('Chamar')}</span>
          <div className="eqc-pessoas">
            {ctx.pessoas.map((p) => {
              const on = f.pessoas.includes(p.id);
              const c = conflitos.find((x) => x.userId === p.id);
              return (
                <button key={p.id} type="button" aria-pressed={on} className={`${on ? 'on' : ''}${c && on ? ' conflito' : ''}`} onClick={() => setF({ ...f, pessoas: on ? f.pessoas.filter((x) => x !== p.id) : [...f.pessoas, p.id] })} title={c && on ? tr('Já tem: {{titulo}}', { titulo: c.titulo }) : ''}>
                  <i>{iniciais(p.nome)}</i> {p.nome}
                </button>
              );
            })}
            {!ctx.pessoas.length && <small>{tr('Ninguém mais na unidade.')}</small>}
          </div>
        </div>
        {!deGestor && <label className="eqc-campo"><span>{tr('Onde')}</span><input className="input" value={f.local} placeholder={tr('Sala, link da chamada…')} onChange={(e) => setF({ ...f, local: e.target.value })} /></label>}
        <label className="eqc-campo"><span>{tr('Detalhes')}</span><textarea className="input" rows={2} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></label>
        {conflitos.length > 0 && (
          <div className="eqc-conflitos" role="status">
            <AlertTriangle size={14} />
            <ul>
              {conflitos.map((c, i) => (
                <li key={i}><strong>{c.nome}</strong> {tr('já tem “{{titulo}}” ({{quando}})', { titulo: c.titulo, quando: new Date(c.inicio).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' }) })}</li>
              ))}
            </ul>
          </div>
        )}
        {erro && <p className="proposal-error" role="alert">{erro}</p>}
        <div className="pp-acoes">
          <button type="button" className="btn btn-quieto" onClick={onFechar}>{tr('Cancelar')}</button>
          <button type="button" className="btn btn-acao" disabled={salvando} onClick={salvar}><Check size={14} /> {conflitos.length ? tr('Marcar mesmo assim') : tr('Marcar')}</button>
        </div>
      </div>
    </div>
  );
}

function DetalheEvento({ e, onFechar, onMudou }: { e: Evento; onFechar: () => void; onMudou: (e: Evento) => void }) {
  const [motivo, setMotivo] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [erro, setErro] = useState('');
  const agir = async (url: string, body: unknown) => {
    setErro('');
    try {
      onMudou((await chamar<{ evento: Evento }>(url, { method: 'POST', body })).evento);
    } catch (x) {
      setErro(msg(x));
    }
  };
  return (
    <div className="pp-fundo" role="presentation" onClick={onFechar}>
      <div className="pp-painel eqc-detalhe" role="dialog" aria-modal="true" aria-labelledby="eqc-det" onClick={(x) => x.stopPropagation()} style={{ ['--ev' as string]: e.cor }}>
        <div className="eqd-topo">
          <span className="eqd-tipo"><i aria-hidden /> {nomeFixo(e.tipoNome)}</span>
          <button type="button" className="eqd-fechar" aria-label={tr('Fechar')} onClick={onFechar}><X size={16} /></button>
        </div>
        <h3 id="eqc-det" className="eqd-titulo">{e.titulo}</h3>
        {e.cancelado && <p className="eqc-cancelado-aviso">{tr('Cancelado: {{motivo}}', { motivo: e.cancelado.motivo })}</p>}
        <dl className="eqd-info">
          <div>
            <dt><CalendarDays size={14} /> {tr('Quando')}</dt>
            <dd>
              {new Date(e.inicio).toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long', ...(e.diaInteiro ? { timeZone: 'UTC' } : {}) })}
              <small>{e.diaInteiro ? tr('dia inteiro') : tr('{{de}} às {{ate}}', { de: hora(e.inicio), ate: hora(e.fim) })}</small>
            </dd>
          </div>
          {e.local && (
            <div>
              <dt><MapPin size={14} /> {tr('Onde')}</dt>
              <dd>{e.local}</dd>
            </div>
          )}
          <div>
            <dt><Building2 size={14} /> {tr('Vale para')}</dt>
            <dd>{nomeFixo(e.onde)}</dd>
          </div>
        </dl>
        {e.descricao && <p className="eqc-desc">{e.descricao}</p>}
        {e.pessoas.length > 0 && (
          <section className="eqd-pessoas">
            <header>
              <span>{tr('Pessoas')}</span>
              <small>{tr('{{feitos}} de {{total}} confirmaram', { feitos: e.pessoas.filter((p) => p.resposta === 'vou').length, total: e.pessoas.length })}</small>
            </header>
            <ul>
              {e.pessoas.map((p) => (
                <li key={p.id}>
                  <Avatar nome={p.nome} tamanho={32} />
                  <span>{p.nome}</span>
                  <em className={`eqd-resp r-${p.resposta}`}>{RESP[p.resposta] || p.resposta}</em>
                </li>
              ))}
            </ul>
          </section>
        )}
        <small className="eqc-por">{tr('Marcado por {{nome}}', { nome: e.criadoPor })}</small>
        {erro && <p className="proposal-error" role="alert">{erro}</p>}
        {!e.cancelado && (
          <div className="pp-acoes">
            {e.minhaResposta && !['folga', 'plantao'].includes(e.tipo) && (
              <div className="segmentado" role="group" aria-label={tr('Sua resposta')}>
                {(['vou', 'talvez', 'nao_vou'] as const).map((r) => (
                  <button key={r} type="button" className={e.minhaResposta === r ? 'active' : ''} aria-pressed={e.minhaResposta === r} onClick={() => agir(`/api/equipe/eventos/${e.id}/responder`, { resposta: r })}>
                    {{ vou: tr('Vou'), talvez: tr('Talvez'), nao_vou: tr('Não vou') }[r]}
                  </button>
                ))}
              </div>
            )}
            {e.podeCancelar &&
              (cancelando ? (
                <span className="eqc-cancelar">
                  <input className="input" autoFocus placeholder={tr('Motivo do cancelamento')} value={motivo} onChange={(x) => setMotivo(x.target.value)} />
                  <button type="button" className="btn ctr-perigo" disabled={!motivo.trim()} onClick={() => agir(`/api/equipe/eventos/${e.id}/cancelar`, { motivo })}>{tr('Cancelar evento')}</button>
                </span>
              ) : (
                <button type="button" className="eqd-cancelar" onClick={() => setCancelando(true)}><X size={14} /> {tr('Cancelar evento')}</button>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Mural ──────────────────────────────────────────────────────────────────

function Mural({ ctx, onToast }: { ctx: Contexto; onToast?: (m: string) => void }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [erro, setErro] = useState('');
  const publicaveis = ctx.escopos.filter((e) => e.gerencia);
  const [f, setF] = useState({ titulo: '', texto: '', escopo: publicaveis[0]?.escopo || 'unidade', fixado: false, pedeCiencia: true, expiraEm: '' });
  const [escrevendo, setEscrevendo] = useState(false);
  const carregar = useCallback(() => chamar<{ posts: Post[] }>('/api/equipe/mural').then((r) => setPosts(r.posts), (e) => setErro(msg(e))), []);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const agir = async (fn: () => Promise<unknown>, ok?: string) => {
    setErro('');
    try {
      await fn();
      await carregar();
      if (ok) onToast?.(ok);
      return true;
    } catch (e) {
      setErro(msg(e));
      return false;
    }
  };
  const publicar = async () => {
    const esc = publicaveis.find((e) => e.escopo === f.escopo) || publicaveis[0];
    const ok = await agir(
      () => chamar('/api/equipe/mural', { method: 'POST', body: { ...f, escopo: esc.escopo, alvoId: esc.alvoId, expiraEm: f.expiraEm ? new Date(`${f.expiraEm}T23:59:00`).toISOString() : null } }),
      tr('Publicado no mural.')
    );
    if (ok) {
      setF({ ...f, titulo: '', texto: '' });
      setEscrevendo(false);
    }
  };
  return (
    <div className="mur">
      {publicaveis.length > 0 &&
        (escrevendo ? (
          <section className="mur-form">
            <input className="input mur-titulo" autoFocus placeholder={tr('Título do aviso')} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} />
            <textarea className="input" rows={4} placeholder={tr('O que a equipe precisa saber')} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} />
            <div className="mur-opcoes">
              {publicaveis.length > 1 && (
                <select className="input" value={f.escopo} onChange={(e) => setF({ ...f, escopo: e.target.value as Escopo['escopo'] })} aria-label={tr('Para quem')}>
                  {publicaveis.map((e) => <option key={e.escopo} value={e.escopo}>{e.escopo === 'unidade' ? nomeUnidade(e.nome) : e.escopo === 'empresa' ? tr('Empresa {{nome}} (todas as unidades)', { nome: nomePadrao(e.nome) }) : tr('Toda a rede')}</option>)}
                </select>
              )}
              <label className="pp-check"><input type="checkbox" checked={f.pedeCiencia} onChange={(e) => setF({ ...f, pedeCiencia: e.target.checked })} /> {tr('pedir “li e estou ciente”')}</label>
              <label className="pp-check"><input type="checkbox" checked={f.fixado} onChange={(e) => setF({ ...f, fixado: e.target.checked })} /> {tr('fixar no topo')}</label>
              <label className="pp-check">{tr('vale até')} <input className="input" type="date" value={f.expiraEm} onChange={(e) => setF({ ...f, expiraEm: e.target.value })} /></label>
            </div>
            <div className="pp-acoes">
              <button type="button" className="btn btn-quieto" onClick={() => setEscrevendo(false)}>{tr('Cancelar')}</button>
              <button type="button" className="btn btn-acao" disabled={!f.titulo.trim()} onClick={publicar}><Megaphone size={14} /> {tr('Publicar')}</button>
            </div>
          </section>
        ) : (
          <button type="button" className="mur-novo" onClick={() => setEscrevendo(true)}><Plus size={15} /> {tr('Escrever no mural')}</button>
        ))}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {!posts ? (
        <p className="cab-vazio">{tr('Carregando…')}</p>
      ) : posts.length ? (
        <ul className="mur-lista">
          {posts.map((p) => {
            const feito = p.pedeCiencia ? p.ciente : p.lido;
            return (
              <li key={p.id} className={`${p.fixado ? 'fixado' : ''}${feito ? ' visto' : ''}`}>
                <div className="mur-cabeca">
                  {p.fixado && <span className="mur-fix"><Pin size={12} /> {tr('Fixado')}</span>}
                  <span className="mur-onde">{nomeFixo(p.onde)}</span>
                  <time>{new Date(p.criadoEm).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' })}</time>
                </div>
                <h3>{p.titulo}</h3>
                {p.texto && <p>{p.texto}</p>}
                <div className="mur-pe">
                  <small>{p.autor}{p.expiraEm ? ` · ${tr('vale até {{data}}', { data: new Date(p.expiraEm).toLocaleDateString(dateLocale()) })}` : ''}</small>
                  {feito ? (
                    <span className="mesa-chip ok"><Check size={12} /> {p.pedeCiencia ? tr('ciente') : tr('lido')}</span>
                  ) : (
                    <button type="button" className="btn rdt-mini btn-acao" onClick={() => agir(() => chamar(`/api/equipe/mural/${p.id}/${p.pedeCiencia ? 'ciente' : 'lido'}`, { method: 'POST' }))}>
                      {p.pedeCiencia ? tr('Li e estou ciente') : tr('Marcar como lido')}
                    </button>
                  )}
                </div>
                {p.leitura && (
                  <div className="mur-leitura">
                    <div className="mur-barra"><i style={{ width: `${p.leitura.total ? (p.leitura.feitos / p.leitura.total) * 100 : 0}%` }} /></div>
                    <small><b className="num">{p.leitura.feitos}/{p.leitura.total}</b> {p.pedeCiencia ? tr('deram ciência') : tr('leram')}</small>
                    {p.leitura.faltam.length > 0 && (
                      <span className="mur-faltam" title={tr('Faltam: {{nomes}}', { nomes: p.leitura.faltam.join(', ') })}>
                        <span>{tr('faltam')}</span>
                        <Avatares nomes={p.leitura.faltam} max={5} tamanho={24} />
                      </span>
                    )}
                    {p.podeGerir && <button type="button" className="btn btn-quieto rdt-mini" onClick={() => agir(() => chamar(`/api/equipe/mural/${p.id}/arquivar`, { method: 'POST' }), tr('Tirado do mural.'))}><Archive size={13} /> {tr('tirar do mural')}</button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="cab-vazio">{tr('Nada no mural ainda.')}{publicaveis.length ? '' : ` ${tr('Quem gerencia a equipe publica aqui.')}`}</p>
      )}
    </div>
  );
}
