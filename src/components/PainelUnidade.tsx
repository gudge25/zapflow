// Painel da unidade: os números da unidade no mesmo desenho da Minha mesa e do Início da Central.
// Cada cargo vê os cartões dos módulos que abre (financeiro, funil, conversas, agenda) e nada
// além disso; valores em R$ só para quem vê valores. A ordem e o tamanho não mudam de cargo para
// cargo: o que muda é quais cartões entram.
import React from 'react';
import { AlertTriangle, ArrowUpRight, Calendar, Layers, MessageSquare, Package, ShieldCheck, TrendingUp, Wallet } from 'lucide-react';
import type { BootstrapData, Contact } from '../types';
import { Colunas, Pilula, Semicirculo } from './ui/Medidores';
import { tr } from '../i18n';
import { nomePadrao } from '../lib/nomes-padrao';

type Etapa = { id: string; label: string };
export type IrDoPainel = { aba: (tab: string) => void; conversa: (contactId: string) => void; estoque: () => void };

const brl = (v: number) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const curto = (v: number) => {
  const n = Math.abs(v || 0);
  if (n >= 1_000_000) return tr('R$ {{valor}} mi', { valor: (v / 1_000_000).toFixed(1).replace('.', ',') });
  if (n >= 10_000) return tr('R$ {{valor}} mil', { valor: Math.round(v / 1000) });
  return brl(v);
};
const iniciais = (s: string) =>
  s
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase();

function Cabeca({ icone, titulo, ir }: { icone: React.ReactNode; titulo: string; ir?: () => void }) {
  return (
    <header>
      <span className="ci-redondo ci-redondo-claro" aria-hidden>
        {icone}
      </span>
      <h3>{titulo}</h3>
      {ir && (
        <button type="button" className="ci-seta" aria-label={tr('Abrir {{titulo}}', { titulo })} onClick={ir}>
          <ArrowUpRight size={15} />
        </button>
      )}
    </header>
  );
}

export function PainelUnidade({
  data,
  dias,
  onDias,
  pode,
  veValores,
  atendeFila,
  ehDono,
  etapas,
  ir,
}: {
  data: BootstrapData;
  dias: number;
  onDias: (d: number) => void;
  /** O cargo abre o módulo? */
  pode: (modulo: string) => boolean;
  veValores: boolean;
  atendeFila: boolean;
  ehDono: boolean;
  etapas: Etapa[];
  ir: IrDoPainel;
}) {
  const um = data.unifiedMetrics;
  const fin = um?.finance;
  const comm = um?.commercial;
  const sys = um?.system;
  const R = (v: number) => (veValores ? curto(v) : '—');

  const cartoes: React.ReactNode[] = [];
  if (pode('financeiro') && veValores) {
    const margem = fin?.operatingMarginPct ?? null;
    cartoes.push(
      <article key="saldo" className="ci-cartao">
        <Cabeca icone={<Wallet size={15} />} titulo={tr('Saldo disponível')} ir={() => ir.aba('cash')} />
        <p className="ci-numero">
          <strong className="num">{curto(fin?.accountsBalanceBrl ?? 0)}</strong>
          <span>
            {tr('resultado {{dias}}d', { dias })} <b className={(fin?.operatingResultBrl ?? 0) >= 0 ? 'is-sobe' : 'is-desce'}>{curto(fin?.operatingResultBrl ?? 0)}</b>
          </span>
        </p>
        <Pilula valor={margem == null ? null : Math.max(0, margem)} rotulo={tr('Margem')} centro={margem == null ? '—' : `${margem.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`} />
      </article>
    );
    const serie = fin?.activitySeries7d || [];
    cartoes.push(
      <article key="receita" className="ci-cartao">
        <Cabeca icone={<TrendingUp size={15} />} titulo={tr('Recebido em {{dias}} dias', { dias })} ir={() => ir.aba('cash')} />
        <p className="ci-numero">
          <strong className="num">{curto(fin?.receivedBrl ?? 0)}</strong>
          <span>
            {tr('a receber')} <b className="is-neutro">{curto(fin?.arOpenBrl ?? 0)}</b>
          </span>
        </p>
        <Colunas valores={serie.map((d) => Math.max(d.receivedBrl, 0))} eixo={serie.map((d) => d.label.slice(0, 2))} agora={serie.length ? serie.length - 1 : undefined} titulo={(i, n) => `${serie[i]?.label}: ${brl(n)}`} />
      </article>
    );
  }
  if (pode('funil')) {
    const porEtapa = etapas.map((e) => data.contacts.filter((c) => c.stage === e.id).length);
    const nomes = etapas.map((e) => {
      const p = String(nomePadrao(e.label)).split(/\s+/);
      const n = (p[0].length <= 3 && p[1] ? p[1] : p[0]).slice(0, 9);
      return n.charAt(0).toUpperCase() + n.slice(1);
    });
    cartoes.push(
      <article key="funil" className="ci-cartao">
        <Cabeca icone={<Layers size={15} />} titulo={tr('Funil')} ir={() => ir.aba('kanban')} />
        <p className="ci-numero">
          <strong className="num">{comm?.negotiationCount ?? 0}</strong>
          <span>
            {tr('em aberto')}
            {veValores ? ` · ${tr('{{valor}} na mesa', { valor: R(comm?.negotiationValueBrl ?? 0) })}` : ''} · <b className="is-sobe">{comm?.closedDealsCount ?? 0}</b> {tr('fechados')}
          </span>
        </p>
        <Colunas valores={porEtapa} eixo={nomes.length > 6 ? nomes.map((n, i) => (i === 0 || i === nomes.length - 1 ? n : '')) : nomes} titulo={(i, n) => `${nomePadrao(etapas[i]?.label)}: ${n}`} />
      </article>
    );
  }
  if (pode('conversas')) {
    const conv = comm?.conversionRatePct ?? null;
    cartoes.push(
      <article key="atendimento" className="ci-cartao">
        <Cabeca icone={<MessageSquare size={15} />} titulo={tr('Atendimento')} ir={() => ir.aba('inbox')} />
        <p className="ci-numero">
          <strong className="num">{um?.conversations.awaitingReplyCount ?? 0}</strong>
          <span>{tr('esperando resposta · {{n}} mensagens hoje', { n: um?.conversations.messagesToday ?? 0 })}</span>
        </p>
        <Semicirculo valor={conv} rotulo={tr('Conversão')} centro={conv == null ? '—' : `${conv.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`} sub={tr('{{count}} pedidos ativos', { count: um?.orders.activeCount ?? 0 })} />
      </article>
    );
  }
  if (pode('agenda') && cartoes.length < 4) {
    cartoes.push(
      <article key="agenda" className="ci-cartao">
        <Cabeca icone={<Calendar size={15} />} titulo={tr('Agenda')} ir={() => ir.aba('meetings')} />
        <p className="ci-numero">
          <strong className="num">{um?.agenda.todayCount ?? 0}</strong>
          <span>{tr('hoje · {{n}} nos próximos dias', { n: um?.agenda.upcomingCount ?? 0 })}</span>
        </p>
        <Pilula
          valor={um?.agenda.total ? Math.round(((um.agenda.doneCount || 0) / Math.max(1, um.agenda.total - (um.agenda.canceledCount || 0))) * 100) : null}
          rotulo={tr('Feitos no período')}
          centro={`${um?.agenda.doneCount ?? 0}`}
        />
      </article>
    );
  }

  // Fila: quem atende a fila vê as conversas mais recentes da unidade; os outros, as suas.
  const fila: Contact[] = pode('conversas')
    ? [...data.contacts].sort((a, b) => String(b.last_message_at || b.created_at || '').localeCompare(String(a.last_message_at || a.created_at || ''))).slice(0, 7)
    : [];
  const nomeEtapa = (id: string) => nomePadrao(etapas.find((e) => e.id === id)?.label) || id;

  const pendencias: { id: string; icone: React.ReactNode; titulo: string; sub: string; onClick: () => void }[] = [];
  if (pode('financeiro') && (fin?.arOverdueCount || 0) > 0)
    pendencias.push({ id: 'venc', icone: <AlertTriangle size={15} />, titulo: tr('{{count}} cobranças vencidas', { count: fin!.arOverdueCount }), sub: veValores ? curto(fin!.arOverdueBrl) : tr('no Financeiro'), onClick: () => ir.aba('cash') });
  if ((pode('catalogo') || pode('financeiro')) && (um?.catalog.lowStockCount || 0) > 0)
    pendencias.push({ id: 'estoque', icone: <Package size={15} />, titulo: tr('{{count}} itens com estoque baixo', { count: um!.catalog.lowStockCount }), sub: tr('Catálogo e estoque'), onClick: ir.estoque });
  if (pode('conversas') && (um?.conversations.awaitingReplyCount || 0) > 0)
    pendencias.push({ id: 'resp', icone: <MessageSquare size={15} />, titulo: tr('{{count}} conversas esperando', { count: um!.conversations.awaitingReplyCount }), sub: tr('Responder agora'), onClick: () => ir.aba('inbox') });
  if (pode('agenda') && (um?.agenda.todayCount || 0) > 0)
    pendencias.push({ id: 'agenda', icone: <Calendar size={15} />, titulo: tr('{{count}} compromissos hoje', { count: um!.agenda.todayCount }), sub: tr('Agenda'), onClick: () => ir.aba('meetings') });

  return (
    <div className="miolo">
      <section className="ci mz pu" aria-label={tr('Painel da unidade')}>
        <div className="pu-topo">
          <p className="ci-sub">{tr('Os números da unidade nos últimos {{dias}} dias, do jeito que o seu cargo vê.', { dias })}</p>
          <div className="ci-filtros" role="group" aria-label={tr('Período')}>
            {[7, 30, 90].map((d) => (
              <button key={d} type="button" className={`ci-chip ${dias === d ? 'is-on' : ''}`} aria-pressed={dias === d} onClick={() => onDias(d)}>
                {tr('{{count}} dias', { count: d })}
              </button>
            ))}
          </div>
        </div>

        {cartoes.length > 0 && (
          <div className="ci-cartoes mz-cartoes" style={{ ['--n' as string]: cartoes.length }}>
            {cartoes}
          </div>
        )}

        <div className="pu-baixo">
          {fila.length > 0 && (
            <section className="ci-bloco pu-fila">
              <Cabeca icone={<MessageSquare size={15} />} titulo={atendeFila ? tr('Conversas recentes da unidade') : tr('Suas conversas recentes')} ir={() => ir.aba('inbox')} />
              <ul className="ci-alertas mz-lista">
                {fila.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => ir.conversa(c.id)}>
                      <span className="mz-av">{iniciais(c.name)}</span>
                      <span>
                        <strong>{c.name}</strong>
                        <small>{c.dossier?.pain || c.phone}</small>
                      </span>
                      <em className="mz-tag">{nomeEtapa(c.stage)}</em>
                      {veValores && (c.deal_value || 0) > 0 && <em className="mz-valor num">{curto(c.deal_value || 0)}</em>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="pu-lado">
            <section className="ci-bloco">
              <Cabeca icone={<AlertTriangle size={15} />} titulo={tr('Pede atenção')} />
              {pendencias.length ? (
                <ul className="ci-alertas mz-lista">
                  {pendencias.map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={p.onClick}>
                        <span className="mz-av">{p.icone}</span>
                        <span>
                          <strong>{p.titulo}</strong>
                          <small>{p.sub}</small>
                        </span>
                        <ArrowUpRight size={14} aria-hidden className="pu-ir" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="ci-vazio">{tr('Nada pendente no que o seu cargo vê. Tudo em dia.')}</p>
              )}
            </section>

            {ehDono && sys && (
              <section className="ci-bloco">
                <Cabeca icone={<ShieldCheck size={15} />} titulo={tr('Saúde do sistema')} ir={() => ir.aba('connections')} />
                <dl className="pu-saude">
                  {(
                    [
                      ['WhatsApp', sys.whatsappConnected, tr('conectado'), tr('desconectado')],
                      [tr('IA'), sys.aiConfigured, tr('ativa'), tr('sem chave')],
                      [tr('Voz'), sys.voiceReady, tr('pronta'), tr('indisponível')],
                      [tr('Agenda'), sys.googleCalendarConnected, 'Google', tr('local')],
                    ] as const
                  ).map(([nome, ok, sim, nao]) => (
                    <div key={nome}>
                      <dt>
                        <i className={`ci-saude ${ok ? '' : 'is-atencao'}`} aria-hidden /> {nome}
                      </dt>
                      <dd>{ok ? sim : nao}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
