import React, { useEffect, useMemo, useState } from 'react';
import { MaisItens, useAosPoucos } from './ui/AosPoucos';
import { CarteiraPainel } from './Carteira';
import { ComissoesPainel } from './Comissoes';
import {
  ArrowDownUp,
  CalendarClock,
  ChevronRight,
  Crown,
  Download,
  Hourglass,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Repeat,
  Search,
  ShoppingBag,
  Sparkles,
  Target,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import type { BootstrapData, Contact, OrderItem } from '../types';
import { CHANNELS, ChannelId, ChannelMark, ChannelTag, brl, channelOf, cleanName, fmtPhone, initials, pct, relTime } from './origin';
import { CustomerSheet360 } from './CustomerSheet360';
import { telefoneCasaComBusca } from '../lib/busca-telefone';
import { tr, dateLocale } from '../i18n';

// O status é o ciclo do cliente, calculado no servidor (carteira.mjs): o mesmo da carteira e da Gestão.
type Status = 'lead' | 'ativo' | 'em_risco' | 'inativo' | 'perdido';
type Filter = 'todos' | Status;
type Sort = 'recentes' | 'ltv' | 'nome';

type Row = {
  c: Contact;
  orders: OrderItem[];
  revenue: number;
  status: Status;
  channel: ChannelId;
  lastActivity: string;
  ticket: number;
};

const STATUS_META: Record<Status, { label: string; tone: string }> = {
  lead: { label: tr('Lead'), tone: 'neutro' },
  ativo: { label: tr('Ativo'), tone: 'menta' },
  em_risco: { label: tr('Em risco'), tone: 'coral' },
  inativo: { label: tr('Inativo'), tone: 'azul' },
  perdido: { label: tr('Perdido'), tone: 'neutro' },
};

const STAGE_LABEL: Record<string, string> = { novo: tr('Novo'), qualificacao: tr('Em análise'), proposta: tr('Proposta'), reuniao: tr('Reunião'), fechado: tr('Fechado') };

const MANUAL_ORIGINS: { label: string; source: string; medium: string }[] = [
  { label: tr('Indicação'), source: 'indicacao', medium: 'referral' },
  { label: 'Instagram', source: 'instagram', medium: 'social' },
  { label: 'Google', source: 'google', medium: 'organic' },
  { label: tr('Site'), source: 'site', medium: 'site' },
  { label: tr('Loja física'), source: 'loja-fisica', medium: 'offline' },
];

const DAY = 86400000;

function buildRows(data: BootstrapData): Row[] {
  const byId = new Map<string, OrderItem[]>();
  const byName = new Map<string, OrderItem[]>();
  const finByContact = data.unifiedMetrics?.byContactFinancial || {};
  for (const o of data.orders) {
    if (o.op_stage === 'cancelado') continue;
    if (o.contact_id) (byId.get(o.contact_id) || byId.set(o.contact_id, []).get(o.contact_id)!).push(o);
    else (byName.get(o.customer_name.toLowerCase()) || byName.set(o.customer_name.toLowerCase(), []).get(o.customer_name.toLowerCase())!).push(o);
  }
  return data.contacts.map((c) => {
    const orders = [...(byId.get(c.id) || []), ...(byName.get(c.name.toLowerCase()) || [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
    const fin = finByContact[c.id];
    const fromOrders = orders.reduce((s, o) => s + (Number(o.total_amount) || 0), 0);
    // Usa faturado/pedidos reais — nunca inventa receita apenas por stage === 'fechado'!
    const revenue = fin ? fin.billedBrl : fromOrders;
    const bought = orders.length > 0 || (fin?.receivedBrl || 0) > 0;
    const lastActivity = [c.last_message_at, orders[0]?.created_at, c.created_at].filter(Boolean).sort().pop() as string;
    const ciclo = (c as Contact & { ciclo?: string }).ciclo;
    // Sem ciclo ainda (base antiga, antes da 1ª rodada da carteira): quem comprou conta como ativo.
    const status: Status = ciclo && ciclo in STATUS_META ? (ciclo as Status) : bought ? 'ativo' : 'lead';
    const purchases = orders.length;
    return {
      c,
      orders,
      revenue,
      status,
      channel: channelOf({ source: c.origin_source, medium: c.origin_medium, gclid: c.origin_gclid }),
      lastActivity,
      ticket: purchases ? revenue / purchases : 0,
    };
  });
}

export function CustomersModule({
  data,
  reload,
  toast,
  openChat,
  newOrderFor,
  openProposals,
  abrirClienteId,
  onAbriuCliente,
}: {
  data: BootstrapData;
  reload: () => Promise<void> | void;
  toast: (m: string) => void;
  openChat: (contactId: string) => void;
  newOrderFor: (name: string) => void;
  openProposals?: () => void;
  abrirClienteId?: string | null;
  onAbriuCliente?: () => void;
}) {
  const [sub, setSub] = useState<'carteira' | 'continuidade' | 'comissoes' | 'segmentos'>('carteira');
  const [filter, setFilter] = useState<Filter>('todos');
  const [channelFilter, setChannelFilter] = useState<ChannelId | 'todos'>('todos');
  const [sort, setSort] = useState<Sort>('recentes');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(abrirClienteId || null);
  useEffect(() => {
    if (!abrirClienteId) return;
    setOpenId(abrirClienteId);
    onAbriuCliente?.();
  }, [abrirClienteId, onAbriuCliente]);
  const [creating, setCreating] = useState(false);
  const [segmentIds, setSegmentIds] = useState<{ label: string; ids: Set<string> } | null>(null);

  const rows = useMemo(() => buildRows(data), [data]);

  const stats = useMemo(() => {
    const buyers = rows.filter((r) => r.status !== 'lead');
    const revenue = buyers.reduce((s, r) => s + r.revenue, 0);
    const recurring = rows.filter((r) => r.orders.length >= 2).length;
    const new30 = rows.filter((r) => Date.now() - new Date(r.c.created_at).getTime() <= 30 * DAY).length;
    const count = (s: Status) => rows.filter((r) => r.status === s).length;
    return {
      total: rows.length,
      buyers: buyers.length,
      revenue,
      ltv: buyers.length ? revenue / buyers.length : 0,
      recurring,
      new30,
      counts: { todos: rows.length, lead: count('lead'), ativo: count('ativo'), em_risco: count('em_risco'), inativo: count('inativo'), perdido: count('perdido') } as Record<Filter, number>,
    };
  }, [rows]);

  const channelsPresent = useMemo(() => {
    const m = new Map<ChannelId, number>();
    for (const r of rows) m.set(r.channel, (m.get(r.channel) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = rows.filter((r) => {
      if (segmentIds && !segmentIds.ids.has(r.c.id)) return false;
      if (filter !== 'todos' && r.status !== filter) return false;
      if (channelFilter !== 'todos' && r.channel !== channelFilter) return false;
      if (!q) return true;
      return telefoneCasaComBusca(r.c.phone, q) || [r.c.name, r.c.phone, r.c.email, r.c.city, r.c.origin_campaign, ...(r.c.dossier?.tags || [])].some((v) => String(v || '').toLowerCase().includes(q));
    });
    list = list.sort((a, b) =>
      sort === 'ltv' ? b.revenue - a.revenue : sort === 'nome' ? cleanName(a.c.name).localeCompare(cleanName(b.c.name)) : b.lastActivity.localeCompare(a.lastActivity)
    );
    return list;
  }, [rows, filter, channelFilter, query, sort, segmentIds]);
  const pagina = useAosPoucos(visible, 60, [filter, channelFilter, query, sort, segmentIds]);

  const segments = useMemo(() => {
    const buyers = rows.filter((r) => r.revenue > 0).sort((a, b) => b.revenue - a.revenue);
    const vipCut = Math.max(1, Math.ceil(buyers.length * 0.2));
    const defs = [
      { id: 'vip', label: 'VIP', desc: tr('Os 20% que mais compraram'), Icon: Crown, tone: 'sol', list: buyers.slice(0, vipCut) },
      { id: 'rec', label: tr('Recorrentes'), desc: tr('Dois pedidos ou mais'), Icon: Repeat, tone: 'azul', list: rows.filter((r) => r.orders.length >= 2) },
      { id: 'novos', label: tr('Novos'), desc: tr('Entraram nos últimos 30 dias'), Icon: Sparkles, tone: 'menta', list: rows.filter((r) => Date.now() - new Date(r.c.created_at).getTime() <= 30 * DAY) },
      { id: 'risco', label: tr('Em risco'), desc: tr('Parcela atrasada, nota baixa, processo atrasado ou recompra passada'), Icon: Hourglass, tone: 'coral', list: rows.filter((r) => r.status === 'em_risco') },
      { id: 'sem', label: tr('Ainda sem compra'), desc: tr('Leads com mais de 7 dias'), Icon: Target, tone: 'lilas', list: rows.filter((r) => r.status === 'lead' && Date.now() - new Date(r.c.created_at).getTime() > 7 * DAY) },
      { id: 'pago', label: tr('Vieram de anúncio'), desc: tr('Origem Google Ads ou Meta Ads'), Icon: ShoppingBag, tone: 'neutro', list: rows.filter((r) => r.channel === 'google_ads' || r.channel === 'meta_ads') },
    ];
    return defs.map((d) => ({ ...d, revenue: d.list.reduce((s, r) => s + r.revenue, 0) }));
  }, [rows]);

  const open = openId ? rows.find((r) => r.c.id === openId) || null : null;

  if (open) {
    return (
      <CustomerSheet360
        contact={open.c}
        orders={open.orders}
        revenue={open.revenue}
        ticket={open.ticket}
        status={open.status}
        statusLabel={STATUS_META[open.status].label}
        statusTone={STATUS_META[open.status].tone}
        channel={open.channel}
        data={data}
        onBack={() => setOpenId(null)}
        reload={reload}
        toast={toast}
        openChat={openChat}
        newOrderFor={newOrderFor}
        openProposals={openProposals}
      />
    );
  }

  return (
    <div className="miolo cli">
      <div className="trk-toolbar">
        <div className="segmentado" role="tablist" aria-label={tr('Seções de clientes')}>
          <button type="button" className={sub === 'carteira' ? 'active' : ''} onClick={() => setSub('carteira')}>
            {tr('Todos ({{n}})', { n: rows.length })}
          </button>
          <button type="button" className={sub === 'continuidade' ? 'active' : ''} onClick={() => setSub('continuidade')}>
            {tr('Carteira e pós-venda')}
          </button>
          <button type="button" className={sub === 'comissoes' ? 'active' : ''} onClick={() => setSub('comissoes')}>
            {tr('Comissões')}
          </button>
          <button type="button" className={sub === 'segmentos' ? 'active' : ''} onClick={() => setSub('segmentos')}>
            {tr('Segmentos')}
          </button>
        </div>
        <div className="trk-toolbar-right">
          <label className="cli-search">
            <Search size={15} />
            <input placeholder={tr('Nome, telefone, cidade, tag…')} value={query} onChange={(e) => setQuery(e.target.value)} />
            {query && (
              <button type="button" aria-label={tr('Limpar busca')} onClick={() => setQuery('')}>
                <X size={13} />
              </button>
            )}
          </label>
          <a className="btn" href="/api/customers/export.csv" title={tr('Exportar planilha')}>
            <Download size={14} /> {tr('Exportar')}
          </a>
          <button className="btn btn-acao" type="button" onClick={() => setCreating(true)}>
            <Plus size={15} /> {tr('Novo cliente')}
          </button>
        </div>
      </div>

      <div className="bento-grid-4">
        <div className="bento-card trk-kpi">
          <div className="bento-head">
            <div>
              <div className="bento-title">{tr('Base de contatos')}</div>
              <div className="bento-sub">{tr('+{{n}} nos últimos 30 dias', { n: stats.new30 })}</div>
            </div>
            <span className="trk-kpi-ico"><UsersRound size={16} /></span>
          </div>
          <div className="bento-big">{stats.total}</div>
          <div className="cli-stack">
            {rows.slice(0, 6).map((r) => (
              <span key={r.c.id} className="trk-avatar sm" title={cleanName(r.c.name)}>{initials(r.c.name)}</span>
            ))}
            {rows.length > 6 && <span className="trk-avatar sm more" title={tr('mais {{n}} clientes', { n: (rows.length - 6).toLocaleString('pt-BR') })}>+{new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(rows.length - 6)}</span>}
          </div>
        </div>
        <div className="bento-card trk-kpi">
          <div className="bento-head">
            <div>
              <div className="bento-title">{tr('Clientes')}</div>
              <div className="bento-sub">{tr('já compraram')}</div>
            </div>
            <span className="trk-kpi-ico"><UserRound size={16} /></span>
          </div>
          <div className="bento-big">{stats.buyers}</div>
          <div className="trk-ratio">
            <div className="trk-ratio-bar"><span style={{ width: `${pct(stats.buyers, stats.total)}%` }} /></div>
            <span className="mono">{tr('{{pct}}% da base', { pct: pct(stats.buyers, stats.total) })}</span>
          </div>
        </div>
        <div className="bento-card trk-kpi">
          <div className="bento-head">
            <div>
              <div className="bento-title">{tr('Recorrência')}</div>
              <div className="bento-sub">{tr('clientes com 2+ pedidos')}</div>
            </div>
            <span className="trk-kpi-ico"><Repeat size={16} /></span>
          </div>
          <div className="bento-big">{pct(stats.recurring, stats.buyers)}%</div>
          <div className="cli-dots" aria-hidden="true">
            {Array.from({ length: 10 }).map((_, i) => (
              <i key={i} className={i < Math.round(pct(stats.recurring, stats.buyers) / 10) ? 'on' : ''} />
            ))}
          </div>
        </div>
        <div className="bento-card trk-kpi trk-kpi-ink">
          <div className="bento-head">
            <div>
              <div className="bento-title">{tr('Valor por cliente')}</div>
              <div className="bento-sub">{tr('receita da carteira {{valor}}', { valor: brl(stats.revenue, true) })}</div>
            </div>
            <span className="trk-kpi-ico"><Crown size={16} /></span>
          </div>
          <div className="bento-big">{brl(stats.ltv, true)}</div>
          <div className="trk-roas">
            <span>{tr('LTV médio')}</span>
            <strong className="mono">{tr('{{count}} compradores', { count: stats.buyers })}</strong>
          </div>
        </div>
      </div>

      {sub === 'carteira' && (
        <section className="trk-panel cli-panel">
          <div className="cli-filters">
            <div className="cli-chips">
              {(['todos', 'ativo', 'lead', 'em_risco', 'inativo', 'perdido'] as Filter[]).map((f) => (
                <button key={f} type="button" className={`cli-chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
                  {f === 'todos' ? tr('Todos') : STATUS_META[f as Status].label}
                  <span className="mono">{stats.counts[f]}</span>
                </button>
              ))}
            </div>
            <div className="cli-filters-right">
              <div className="cli-origins" role="group" aria-label={tr('Filtrar por origem')}>
                <button type="button" className={`cli-origin ${channelFilter === 'todos' ? 'on' : ''}`} onClick={() => setChannelFilter('todos')} title={tr('Todas as origens')}>
                  {tr('Todas')}
                </button>
                {channelsPresent.map(([ch, n]) => (
                  <button
                    key={ch}
                    type="button"
                    className={`cli-origin icon ${channelFilter === ch ? 'on' : ''}`}
                    onClick={() => setChannelFilter(channelFilter === ch ? 'todos' : ch)}
                    title={`${CHANNELS[ch].label} · ${n}`}
                    aria-label={`${CHANNELS[ch].label} · ${n}`}
                  >
                    <ChannelMark channel={ch} size={24} />
                  </button>
                ))}
              </div>
              <button
                className="btn btn-quieto cli-sort"
                type="button"
                onClick={() => setSort(sort === 'recentes' ? 'ltv' : sort === 'ltv' ? 'nome' : 'recentes')}
                title={tr('Alternar ordenação')}
              >
                <ArrowDownUp size={14} /> {sort === 'recentes' ? tr('Mais recentes') : sort === 'ltv' ? tr('Maior valor') : tr('A–Z')}
              </button>
            </div>
          </div>

          {segmentIds && (
            <div className="cli-segment-on">
              {tr('Segmento')} <strong>{segmentIds.label}</strong> · {tr('{{count}} contatos', { count: visible.length })}
              <button type="button" onClick={() => setSegmentIds(null)} aria-label={tr('Remover segmento')}><X size={13} /></button>
            </div>
          )}

          <div className="cli-table" role="table">
            <div className="cli-tr cli-th" role="row">
              <span>{tr('Cliente')}</span>
              <span>{tr('Origem')}</span>
              <span>{tr('Situação')}</span>
              <span className="r">{tr('Pedidos')}</span>
              <span className="r">{tr('Valor gasto')}</span>
              <span className="r">{tr('Última interação')}</span>
              <span />
            </div>
            {visible.length === 0 && <div className="trk-empty-line">{tr('Nenhum contato com esses filtros.')}</div>}
            {pagina.itens.map((r) => (
              <button key={r.c.id} type="button" className={`cli-tr ${openId === r.c.id ? 'sel' : ''}`} role="row" onClick={() => setOpenId(r.c.id)}>
                <span className="cli-who">
                  <span className={`trk-avatar st-${r.status}`}>{initials(r.c.name)}</span>
                  <span>
                    <strong>{cleanName(r.c.name)}</strong>
                    <em className="mono">{fmtPhone(r.c.phone)}{r.c.city ? ` · ${r.c.city}` : ''}</em>
                  </span>
                </span>
                <span className="cli-origin-cell">
                  <ChannelTag channel={r.channel} />
                  {r.c.origin_campaign && <em>{r.c.origin_campaign}</em>}
                </span>
                <span>
                  <span className={`cli-status tom-${STATUS_META[r.status].tone}`}>
                    <i />
                    {STATUS_META[r.status].label}
                  </span>
                </span>
                <span className="r mono">{r.orders.length || (r.status === 'lead' ? '—' : 1)}</span>
                <span className="r mono strong">{r.revenue > 0 ? brl(r.revenue) : '—'}</span>
                <span className="r cli-when">{relTime(r.lastActivity)}</span>
                <span className="cli-chev"><ChevronRight size={15} /></span>
              </button>
            ))}
            <MaisItens resta={pagina.resta} total={pagina.total} passo={pagina.passo} onMais={pagina.mais} />
          </div>
        </section>
      )}

      {sub === 'comissoes' && <ComissoesPainel />}
      {sub === 'continuidade' && <CarteiraPainel abrirCliente={(id) => setOpenId(id)} abrirPropostas={openProposals} />}

      {sub === 'segmentos' && (
        <div className="cli-segments">
          {segments.map((s) => (
            <article className="cli-seg" key={s.id}>
              <header>
                <span className={`orig-mark tom-${s.tone}`} style={{ width: 40, height: 40 }}>
                  <s.Icon size={18} />
                </span>
                <div>
                  <strong>{s.label}</strong>
                  <span>{s.desc}</span>
                </div>
              </header>
              <div className="cli-seg-nums">
                <div>
                  <span>{tr('Contatos')}</span>
                  <strong className="mono">{s.list.length}</strong>
                </div>
                <div>
                  <span>{tr('Receita')}</span>
                  <strong className="mono">{s.revenue > 0 ? brl(s.revenue, true) : '—'}</strong>
                </div>
              </div>
              <footer>
                <div className="cli-stack">
                  {s.list.slice(0, 5).map((r) => (
                    <span key={r.c.id} className="trk-avatar sm" title={cleanName(r.c.name)}>{initials(r.c.name)}</span>
                  ))}
                  {s.list.length === 0 && <span className="cli-seg-empty">{tr('ninguém aqui')}</span>}
                </div>
                <button
                  className="btn btn-quieto"
                  type="button"
                  disabled={s.list.length === 0}
                  onClick={() => {
                    setSegmentIds({ label: s.label, ids: new Set(s.list.map((r) => r.c.id)) });
                    setFilter('todos');
                    setChannelFilter('todos');
                    setSub('carteira');
                  }}
                >
                  {tr('Ver lista')} <ChevronRight size={14} />
                </button>
              </footer>
            </article>
          ))}
        </div>
      )}

      {creating && <NewCustomerDrawer onClose={() => setCreating(false)} reload={reload} toast={toast} onCreated={(id) => setOpenId(id)} />}
    </div>
  );
}

function CustomerDrawer({
  row,
  onClose,
  reload,
  toast,
  openChat,
  newOrderFor,
}: {
  row: Row;
  onClose: () => void;
  reload: () => Promise<void> | void;
  toast: (m: string) => void;
  openChat: (id: string) => void;
  newOrderFor: (name: string) => void;
}) {
  const { c } = row;
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({
    name: cleanName(c.name) === c.name ? c.name : c.name,
    phone: c.phone,
    email: c.email || '',
    doc: c.doc || '',
    city: c.city || '',
    notes: c.notes || '',
    tags: (c.dossier?.tags || []).join(', '),
  });

  const patch = async (body: Record<string, unknown>, msg: string) => {
    const r = await fetch(`/api/customers/${c.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) return toast(j.error || tr('Não foi possível salvar.'));
    toast(msg);
    await reload();
  };

  const firstOrder = row.orders[row.orders.length - 1];
  const timeline = [
    c.origin_at ? { at: c.origin_at, label: tr('Clicou em {{canal}}', { canal: CHANNELS[row.channel].label }), sub: c.origin_campaign || c.origin_ref || '' } : null,
    { at: c.created_at, label: tr('Entrou na base'), sub: '' },
    firstOrder ? { at: firstOrder.created_at, label: tr('Primeira compra'), sub: `${firstOrder.item_name} · ${brl(firstOrder.total_amount)}` } : null,
    row.orders.length > 1 ? { at: row.orders[0].created_at, label: tr('Última compra'), sub: `${row.orders[0].item_name} · ${brl(row.orders[0].total_amount)}` } : null,
    c.last_message_at ? { at: c.last_message_at, label: tr('Última mensagem'), sub: STAGE_LABEL[c.stage] ? tr('Etapa: {{etapa}}', { etapa: STAGE_LABEL[c.stage] }) : '' } : null,
  ]
    .filter(Boolean)
    .sort((a, b) => String(a!.at).localeCompare(String(b!.at))) as { at: string; label: string; sub: string }[];

  return (
    <div className="zf-drawer-veil" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="zf-drawer cli-drawer" role="dialog" aria-label={tr('Ficha de {{nome}}', { nome: cleanName(c.name) })}>
        <header className="cli-d-head">
          <button className="trk-icon-btn cli-d-close" type="button" aria-label={tr('Fechar')} onClick={onClose}><X size={16} /></button>
          <span className={`trk-avatar xl st-${row.status}`}>{initials(c.name)}</span>
          <div className="cli-d-id">
            <h3>{cleanName(c.name)}</h3>
            <span className="mono">{fmtPhone(c.phone)}</span>
            <div className="cli-d-tags">
              <span className={`cli-status tom-${STATUS_META[row.status].tone}`}><i />{STATUS_META[row.status].label}</span>
              {(c.dossier?.tags || []).slice(0, 4).map((t) => (
                <span key={t} className="cli-tag">#{t}</span>
              ))}
            </div>
          </div>
          <div className="cli-d-actions">
            <button className="btn btn-acao" type="button" onClick={() => openChat(c.id)}><MessageSquare size={14} /> {tr('Conversa')}</button>
            <button className="btn" type="button" onClick={() => newOrderFor(c.name)}><ShoppingBag size={14} /> {tr('Novo pedido')}</button>
            <a className="btn" href={`https://wa.me/${c.phone}`} target="_blank" rel="noreferrer" title={tr('Abrir no WhatsApp')}><Phone size={14} /></a>
          </div>
        </header>

        <div className="zf-drawer-body cli-d-body">
          <div className="cli-d-metrics">
            <div><span>{tr('Valor gasto')}</span><strong className="mono">{row.revenue > 0 ? brl(row.revenue) : '—'}</strong></div>
            <div><span>{tr('Pedidos')}</span><strong className="mono">{row.orders.length}</strong></div>
            <div><span>{tr('Ticket médio')}</span><strong className="mono">{row.ticket > 0 ? brl(row.ticket) : '—'}</strong></div>
            <div><span>{tr('Na base há')}</span><strong className="mono">{relTime(c.created_at)}</strong></div>
          </div>

          <section className="cli-d-sec">
            <h4>{tr('Origem')}</h4>
            {row.channel !== 'direct' ? (
              <div className="cli-d-origin">
                <ChannelMark channel={row.channel} size={40} />
                <div>
                  <strong>{CHANNELS[row.channel].label}</strong>
                  <span>{c.origin_campaign || tr('sem campanha')}</span>
                </div>
                {c.origin_ref && <span className="trk-ref mono">{c.origin_ref}</span>}
              </div>
            ) : (
              <div className="cli-d-noorigin">
                <p>{tr('Sem origem registrada. Marque de onde veio:')}</p>
                <div className="cli-chips">
                  {MANUAL_ORIGINS.map((o) => (
                    <button key={o.source} type="button" className="cli-chip" onClick={() => patch({ origin_source: o.source, origin_medium: o.medium }, tr('Origem registrada.'))}>
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {(c.origin_source || c.origin_medium || c.origin_content || c.origin_term) && (
              <dl className="cli-d-dl">
                {c.origin_source && (<>{/* i18n-ignore */}<dt>utm_source</dt><dd className="mono">{c.origin_source}</dd></>)}
                {c.origin_medium && (<>{/* i18n-ignore */}<dt>utm_medium</dt><dd className="mono">{c.origin_medium}</dd></>)}
                {c.origin_content && (<><dt>{tr('anúncio')}</dt><dd className="mono">{c.origin_content}</dd></>)}
                {c.origin_term && (<><dt>{tr('palavra-chave')}</dt><dd className="mono">{c.origin_term}</dd></>)}
                {c.origin_gclid && (<>{/* i18n-ignore */}<dt>gclid</dt><dd className="mono">{tr('capturado · entra no CSV do Google Ads')}</dd></>)}
              </dl>
            )}
          </section>

          <section className="cli-d-sec">
            <div className="cli-d-sec-head">
              <h4>{tr('Dados')}</h4>
              {!editing ? (
                <button className="btn btn-quieto" type="button" onClick={() => setEditing(true)}><Pencil size={13} /> {tr('Editar')}</button>
              ) : (
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn btn-quieto" type="button" onClick={() => setEditing(false)}>{tr('Cancelar')}</button>
                  <button
                    className="btn btn-acao"
                    type="button"
                    onClick={async () => {
                      await patch({ ...f, tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean) }, tr('Cliente atualizado.'));
                      setEditing(false);
                    }}
                  >
                    {tr('Salvar')}
                  </button>
                </div>
              )}
            </div>
            {!editing ? (
              <ul className="cli-d-info">
                <li><Mail size={14} /><span>{c.email || <em>{tr('sem e-mail')}</em>}</span></li>
                <li><UserRound size={14} /><span className="mono">{c.doc || <em>{tr('sem CPF/CNPJ')}</em>}</span></li>
                <li><MapPin size={14} /><span>{c.city || <em>{tr('sem cidade')}</em>}</span></li>
                {c.notes && <li className="note"><span>{c.notes}</span></li>}
              </ul>
            ) : (
              <div className="trk-form-grid">
                <label className="trk-field trk-field-wide"><span>{tr('Nome', { context: 'pessoa' })}</span><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
                <label className="trk-field"><span>{tr('Telefone')}</span><input className="input mono" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
                <label className="trk-field"><span>E-mail</span><input className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
                <label className="trk-field"><span>CPF / CNPJ</span><input className="input mono" value={f.doc} onChange={(e) => setF({ ...f, doc: e.target.value })} /></label>
                <label className="trk-field"><span>{tr('Cidade')}</span><input className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
                <label className="trk-field trk-field-wide"><span>{tr('Tags (separadas por vírgula)')}</span><input className="input" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} /></label>
                <label className="trk-field trk-field-wide"><span>{tr('Anotações')}</span><textarea className="textarea" rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
              </div>
            )}
          </section>

          <section className="cli-d-sec">
            <h4>{tr('Pedidos')}</h4>
            {row.orders.length === 0 ? (
              <p className="cli-d-muted">{c.stage === 'fechado' ? tr('Negócio fechado no funil · {{valor}}', { valor: brl(Number(c.deal_value) || 0) }) : tr('Nenhum pedido ainda.')}</p>
            ) : (
              <ul className="cli-d-orders">
                {row.orders.map((o) => (
                  <li key={o.id}>
                    <span className="cli-d-oico"><ShoppingBag size={14} /></span>
                    <div>
                      <strong>{o.item_name.replace(/\s*\(.*?\)\s*/g, ' ').trim()}</strong>
                      <span>{o.quantity}× · {new Date(o.created_at).toLocaleDateString(dateLocale())}</span>
                    </div>
                    <b className="mono">{brl(o.total_amount)}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="cli-d-sec">
            <h4>{tr('Linha do tempo')}</h4>
            <ol className="cli-d-timeline">
              {timeline.map((ev, i) => (
                <li key={i}>
                  <i />
                  <div>
                    <strong>{ev.label}</strong>
                    {ev.sub && <span>{ev.sub}</span>}
                  </div>
                  <time className="mono">
                    <CalendarClock size={11} /> {new Date(ev.at).toLocaleDateString(dateLocale(), { day: '2-digit', month: 'short' }).replace('.', '')}
                  </time>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </aside>
    </div>
  );
}

function NewCustomerDrawer({
  onClose,
  reload,
  toast,
  onCreated,
}: {
  onClose: () => void;
  reload: () => Promise<void> | void;
  toast: (m: string) => void;
  onCreated: (id: string) => void;
}) {
  const [f, setF] = useState({ name: '', phone: '', email: '', city: '', doc: '', notes: '', origin: '' });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!f.name.trim() || !f.phone.trim()) return toast(tr('Nome e telefone são obrigatórios.'));
    setSaving(true);
    const o = MANUAL_ORIGINS.find((m) => m.source === f.origin);
    const r = await fetch('/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...f, origin_source: o?.source || '', origin_medium: o?.medium || '' }),
    });
    const j = await r.json();
    setSaving(false);
    if (!r.ok) return toast(j.error || tr('Não foi possível cadastrar.'));
    toast(tr('Cliente cadastrado.'));
    await reload();
    onClose();
    onCreated(j.id);
  };
  return (
    <div className="zf-drawer-veil" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="zf-drawer" role="dialog" aria-label={tr('Novo cliente')}>
        <header className="zf-drawer-head">
          <div>
            <h3>{tr('Novo cliente')}</h3>
            <p>{tr('Entra na carteira e já aparece em Conversas')}</p>
          </div>
          <button className="trk-icon-btn" type="button" aria-label={tr('Fechar')} onClick={onClose}><X size={16} /></button>
        </header>
        <div className="zf-drawer-body">
          <div className="trk-form-grid">
            <label className="trk-field trk-field-wide"><span>{tr('Nome', { context: 'pessoa' })}</span><input className="input" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            <label className="trk-field"><span>WhatsApp</span><input className="input mono" placeholder="11 99999-9999" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
            <label className="trk-field"><span>E-mail</span><input className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
            <label className="trk-field"><span>CPF / CNPJ</span><input className="input mono" value={f.doc} onChange={(e) => setF({ ...f, doc: e.target.value })} /></label>
            <label className="trk-field"><span>{tr('Cidade')}</span><input className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
          </div>
          <div className="trk-field">
            <span>{tr('Como chegou')}</span>
            <div className="cli-chips">
              {MANUAL_ORIGINS.map((o) => (
                <button key={o.source} type="button" className={`cli-chip ${f.origin === o.source ? 'on' : ''}`} onClick={() => setF({ ...f, origin: f.origin === o.source ? '' : o.source })}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          <label className="trk-field"><span>{tr('Anotações')}</span><textarea className="textarea" rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
        </div>
        <footer className="zf-drawer-foot">
          <button className="btn btn-quieto" type="button" onClick={onClose}>{tr('Cancelar')}</button>
          <button className="btn btn-acao" type="button" disabled={saving} onClick={save}><Plus size={14} /> {tr('Cadastrar')}</button>
        </footer>
      </aside>
    </div>
  );
}
