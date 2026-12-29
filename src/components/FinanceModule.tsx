import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { simbolo } from '../lib/moeda';
import { BuscaCliente } from './ui/BuscaCliente';
import { useAosPoucos, MaisItens } from './ui/AosPoucos';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileText,
  Landmark,
  Layers,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { CashflowPillChart, HorizontalRankBars, RadialSegmentedGauge } from './FinanceCharts';
import { emitZapFlowSync, subscribeZapFlowSync } from '../lib/liveSync';
import { copyToClipboard } from '../lib/clipboard';
import { tr } from '../i18n';
import { paisAtual, useNoBrasil } from '../lib/pais';

type FinSubTab = 'visao' | 'fluxo' | 'lancamentos' | 'contratos' | 'ia' | 'rentabilidade' | 'fechamento';
type DrawerKind =
  | null
  | 'entry'
  | 'entry_detail'
  | 'transfer'
  | 'import'
  | 'contract'
  | 'contract_detail'
  | 'project'
  | 'budget'
  | 'prices'
  | 'price_add'
  | 'ai_call_detail'
  | 'prof_detail'
  | 'pix_config'
  | 'pix_charge'
  | 'supplier'
  | 'pay_entry'
  | 'refund_entry';

function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  const s = String(iso).slice(0, 10);
  const [y, m, d] = s.split('-');
  if (!y || !m || !d) return s;
  return `${d}/${m}/${y}`;
}

function fmtMoney(v: number | null | undefined, digits = 2) {
  if (v == null || !Number.isFinite(Number(v))) return tr('Indisponível');
  return Number(v).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function dueBadge(dueDate?: string | null, status?: string) {
  if (!dueDate) return null;
  if (status === 'paid') return { label: tr('Liquidado'), tone: 'ok' };
  if (status === 'refunded') return { label: tr('Estornado'), tone: 'muted' };
  if (status === 'canceled') return { label: tr('Cancelado'), tone: 'muted' };
  const today = new Date().toISOString().slice(0, 10);
  const diff = Math.round((new Date(`${dueDate.slice(0, 10)}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86400_000);
  if (diff < 0) return { label: tr('Vencido há {{dias}}d', { dias: Math.abs(diff) }), tone: 'alerta' };
  if (diff === 0) return { label: tr('Vence hoje'), tone: 'alerta' };
  if (diff <= 5) return { label: tr('Vence em {{dias}}d', { dias: diff }), tone: 'warn' };
  return { label: status === 'partial' ? tr('Parcial') : tr('Em aberto'), tone: 'muted' };
}

const ORIGIN_LABELS: Record<string, string> = {
  order: tr('Pedido'),
  contract: tr('Contrato'),
  campaign: tr('Campanha'),
  agent: tr('Agente'),
  ai_usage: tr('Consumo IA'),
  supplier: tr('Fornecedor'),
  api: 'API',
  project: tr('Projeto'),
  manual: tr('Manual'),
  import: tr('Extrato'),
  pix: 'Pix EMVCo',
  restock: tr('Reposição'),
  legacy_expense: tr('Despesa'),
  transfer: tr('Transferência'),
};

const PROVIDER_NAMES: Record<string, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Google Gemini',
  grok: 'xAI Grok',
  openrouter: 'OpenRouter',
  ollama: tr('Ollama (Local)'),
};

export function FinanceModule({
  bootstrapData,
  marketPulse,
  loadMarketPulse,
  reloadBootstrap,
  toast,
  openConsult,
  openConnections,
  openExecutiveReport,
}: {
  bootstrapData: any;
  marketPulse: { loading?: boolean; usd?: string; selic?: string };
  loadMarketPulse: () => void;
  reloadBootstrap: () => Promise<void>;
  toast: (msg: string) => void;
  openConsult: (prompt: string) => void;
  openConnections?: () => void;
  openExecutiveReport: () => void;
}) {
  const [sub, setSub] = useState<FinSubTab>('visao');
  // Empresa fora do Brasil: sem Pix (chave, nova cobrança, confirmação), sem SELIC e sem IPCA.
  // Cobranças Pix antigas continuam visíveis, só para leitura.
  const noBrasil = useNoBrasil();
  const [days, setDays] = useState(30);
  const [ov, setOv] = useState<any>(null);
  const [prof, setProf] = useState<any>(null);
  const [aiPrices, setAiPrices] = useState<any[]>([]);
  const [fxRates, setFxRates] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Controles visuais
  const [chartMode, setChartMode] = useState<'both' | 'realized' | 'forecast'>('both');
  const [chartStyle, setChartStyle] = useState<'bars' | 'line'>('bars');
  const [fluxAccountFilter, setFluxAccountFilter] = useState('all');

  // Receitas & Despesas
  const [lancSection, setLancSection] = useState<'ledger' | 'pix' | 'stock'>('ledger');
  const [entryFilter, setEntryFilter] = useState<'all' | 'ar' | 'ap' | 'paid' | 'overdue'>('all');
  const [entrySearch, setEntrySearch] = useState('');
  const [entryAccountFilter, setEntryAccountFilter] = useState('all');
  const [entryOriginFilter, setEntryOriginFilter] = useState('all');
  const [entrySort, setEntrySort] = useState<'due_desc' | 'due_asc' | 'amount_desc' | 'amount_asc'>('due_desc');
  const [selectedEntryIds, setSelectedEntryIds] = useState<string[]>([]);
  const [showAdvancedEntry, setShowAdvancedEntry] = useState(false);

  // IA & Rentabilidade
  const [aiInvestigateTab, setAiInvestigateTab] = useState<'agents' | 'models' | 'providers' | 'modules' | 'consult' | 'projects' | 'clients'>('agents');
  const [aiDrillKey, setAiDrillKey] = useState<string | null>(null);
  const [profTab, setProfTab] = useState<'clients' | 'agents' | 'campaigns' | 'projects'>('clients');

  // Drawers & entidades em foco
  const [drawer, setDrawer] = useState<DrawerKind>(null);
  const [targetEntry, setTargetEntry] = useState<any>(null);
  const [targetContract, setTargetContract] = useState<any>(null);
  const [selectedAiCall, setSelectedAiCall] = useState<any>(null);
  const [selectedProfEntity, setSelectedProfEntity] = useState<{ kind: string; item: any } | null>(null);

  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payMethod, setPayMethod] = useState(() => (paisAtual() === 'BR' ? 'pix' : 'transfer'));

  // Forms
  const [entryForm, setEntryForm] = useState({
    entry_type: 'expense',
    title: '',
    category_name: 'Administrativo & Operacional',
    cost_type: 'fixed',
    amount: '',
    due_date: new Date().toISOString().slice(0, 10),
    account_id: 'acc_main',
    project_id: '',
    installments: '1',
    recurrence_rule: 'none',
    recurrence_count: '3',
    status: 'pending',
    is_shared: false,
  });

  const [transferForm, setTransferForm] = useState({ fromAccountId: 'acc_main', toAccountId: 'acc_cash', amount: '', note: '' });

  const [contractForm, setContractForm] = useState({
    kind: 'client',
    title: '',
    object: '',
    contact_id: '',
    supplier_id: '',
    project_id: '',
    total: '',
    installments: '12',
    periodicity: 'monthly',
    start_date: new Date().toISOString().slice(0, 10),
    due_day: '10',
    auto_renew: false,
    readjustment_index: paisAtual() === 'BR' ? 'IPCA' : '',
    owner_name: '',
    generate_entries: true,
  });

  const [projectForm, setProjectForm] = useState({
    name: '',
    kind: 'project',
    contact_id: '',
    budget: '',
    allocation_rule: 'direct',
    shared_expense_share_pct: '0',
    notes: '',
  });

  const [budgetForm, setBudgetForm] = useState({
    scope_type: 'ai',
    scope_id: '*',
    scope_label: tr('Consumo mensal de IA'),
    period: 'monthly',
    limitBrl: '200',
    enforce_block: false,
  });

  const [priceForm, setPriceForm] = useState({
    provider: 'openai',
    model_pattern: '',
    version: `v${new Date().toISOString().slice(0, 10)}`,
    currency: 'USD',
    input_per_1m: '',
    output_per_1m: '',
    cache_read_per_1m: '',
    billing_mode: 'token',
    infra_cost_per_call_brl: '0',
  });

  const [pixCfg, setPixCfg] = useState({
    key: bootstrapData?.pixConfig?.key || '',
    merchantName: bootstrapData?.pixConfig?.merchantName || 'ZAPFLOW',
    city: bootstrapData?.pixConfig?.city || 'SAO PAULO',
  });
  const [pixChargeForm, setPixChargeForm] = useState({ amount: '', description: '', contact_id: '', due_date: new Date().toISOString().slice(0, 10) });
  const [lastGeneratedPix, setLastGeneratedPix] = useState<any>(null);
  const [supForm, setSupForm] = useState({ name: '', phone: '', category: 'Insumos' });

  // Importador CSV/XLSX/OFX
  const [impFile, setImpFile] = useState<{ filename: string; contentBase64: string } | null>(null);
  const [impPreview, setImpPreview] = useState<any>(null);
  const [impBusy, setImpBusy] = useState(false);

  // Fechamento WhatsApp
  const [closePhone, setClosePhone] = useState('');

  const loadAll = useCallback(async (propagate = false) => {
    setLoading(true);
    try {
      // A visão geral abre a tela; o resto (rentabilidade, preços de IA, auditoria) chega por trás.
      const json = (u: string) => fetch(u).then((r) => r.json()).catch(() => ({ ok: false }));
      const pOv = json(`/api/finance/v3/overview?days=${days}`);
      const pProf = json(`/api/finance/v3/profitability?days=${days}`);
      const pPrices = json('/api/finance/v3/ai/prices');
      const pAudit = json('/api/finance/v3/audit');
      const rOv = await pOv;
      if (!rOv.ok) throw new Error(tr('Falha ao carregar o Financeiro.'));
      setLoadError('');
      setOv(rOv);
      setLoading(false);
      const [rProf, rPrices, rAudit] = await Promise.all([pProf, pPrices, pAudit]);
      if (rProf.ok) setProf(rProf);
      if (rPrices.ok) {
        setAiPrices(rPrices.prices || []);
        setFxRates(rPrices.fx || []);
      }
      if (rAudit.ok) setAuditLogs(rAudit.logs || []);
      if (propagate) {
        await reloadBootstrap();
        emitZapFlowSync(['finance', 'dashboard', 'kanban']);
      }
    } catch {
      setLoadError(tr('Não foi possível carregar os dados financeiros.'));
    } finally {
      setLoading(false);
    }
  }, [days, reloadBootstrap]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    return subscribeZapFlowSync(({ domains }) => {
      if (domains.includes('all') || domains.includes('kanban') || domains.includes('orders') || domains.includes('proposals')) {
        loadAll(false);
      }
    });
  }, [loadAll]);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  useEffect(() => {
    if (bootstrapData?.pixConfig) {
      setPixCfg({
        key: bootstrapData.pixConfig.key || '',
        merchantName: bootstrapData.pixConfig.merchantName || 'ZAPFLOW',
        city: bootstrapData.pixConfig.city || 'SAO PAULO',
      });
    }
  }, [bootstrapData?.pixConfig]);

  // Lançamentos filtrados e ordenados (Central Operacional)
  const filteredEntries = useMemo(() => {
    const list: any[] = ov?.entries || [];
    const q = entrySearch.trim().toLowerCase();
    const out = list.filter((e) => {
      if (entryFilter === 'ar' && !(e.entry_type === 'income' && !['paid', 'refunded', 'canceled'].includes(e.status))) return false;
      if (entryFilter === 'ap' && !(e.entry_type === 'expense' && !['paid', 'refunded', 'canceled'].includes(e.status))) return false;
      if (entryFilter === 'paid' && e.status !== 'paid') return false;
      if (entryFilter === 'overdue' && e.status !== 'overdue') return false;
      if (entryAccountFilter !== 'all' && e.account_id !== entryAccountFilter) return false;
      if (entryOriginFilter !== 'all' && e.origin_type !== entryOriginFilter) return false;
      if (q && !`${e.title} ${e.category_name} ${e.description || ''} ${e.origin_type}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return out.sort((a, b) => {
      if (entrySort === 'due_asc') return String(a.due_date).localeCompare(String(b.due_date));
      if (entrySort === 'amount_desc') return Number(b.amount_cents || 0) - Number(a.amount_cents || 0);
      if (entrySort === 'amount_asc') return Number(a.amount_cents || 0) - Number(b.amount_cents || 0);
      return String(b.due_date).localeCompare(String(a.due_date));
    });
  }, [ov, entryFilter, entrySearch, entryAccountFilter, entryOriginFilter, entrySort]);

  const filteredTotals = useMemo(() => {
    let total = 0;
    let paid = 0;
    let open = 0;
    let overdue = 0;
    for (const e of filteredEntries) {
      if (!['income', 'expense'].includes(e.entry_type)) continue;
      const sign = e.entry_type === 'income' ? 1 : -1;
      total += (e.amountBrl || 0) * sign;
      paid += (e.paidBrl || 0) * sign;
      open += e.openBrl || 0;
      if (e.status === 'overdue') overdue += e.openBrl || 0;
    }
    return { total, paid, open, overdue };
  }, [filteredEntries]);

  // Extrato cronológico do fluxo de caixa (por conta)
  const chronologicalLedger = useMemo(() => {
    const accounts: any[] = ov?.accounts || [];
    const initialCents =
      fluxAccountFilter === 'all'
        ? accounts.reduce((sum, a) => sum + Number(a.initial_balance_cents || 0), 0)
        : Number(accounts.find((a) => a.id === fluxAccountFilter)?.initial_balance_cents || 0);

    const list: any[] = (ov?.entries || [])
      .filter((e: any) => fluxAccountFilter === 'all' || e.account_id === fluxAccountFilter)
      .filter((e: any) => {
        if (chartMode === 'realized') return e.status === 'paid' || e.status === 'partial';
        if (chartMode === 'forecast') return ['pending', 'partial', 'overdue', 'planned'].includes(e.status);
        return true;
      })
      .slice()
      .sort((a: any, b: any) => String(a.paid_at || a.due_date).localeCompare(String(b.paid_at || b.due_date)));

    let runningCents = initialCents;
    const rows = list.map((e: any) => {
      const valCents =
        chartMode === 'forecast'
          ? Math.max(0, Number(e.amount_cents || 0) - Number(e.discount_cents || 0) - Number(e.paid_cents || 0))
          : e.status === 'paid' || e.status === 'partial'
            ? Math.max(0, Number(e.paid_cents || 0) - Number(e.refunded_cents || 0))
            : Number(e.amount_cents || 0);
      const signed = e.entry_type === 'income' || e.entry_type === 'transfer_in' ? valCents : -valCents;
      runningCents += signed;
      return { ...e, flowAmountBrl: signed / 100, runningBalanceBrl: runningCents / 100 };
    });

    return { initialBrl: initialCents / 100, finalBrl: runningCents / 100, rows: rows.reverse() };
  }, [ov, fluxAccountFilter, chartMode]);

  // Métricas resumidas de contratos
  const contractStats = useMemo(() => {
    const list: any[] = ov?.contracts || [];
    const active = list.filter((c) => c.status === 'active');
    return {
      totalContracted: list.reduce((s, c) => s + (c.totalBrl || 0), 0),
      recurringMonthly: active.filter((c) => c.periodicity === 'monthly' && c.kind === 'client').reduce((s, c) => s + (c.recurringBrl || 0), 0),
      activeCount: active.length,
      expiringCount: list.filter((c) => c.expiringSoon).length,
      openTotal: list.reduce((s, c) => s + (c.openBrl || 0), 0),
    };
  }, [ov]);

  // Chamadas de IA filtradas por drill-down
  const aiCallsFiltered = useMemo(() => {
    const list: any[] = ov?.ai?.recentCalls || [];
    if (!aiDrillKey) return list;
    return list.filter((c) => {
      if (aiInvestigateTab === 'agents') return c.agentId === aiDrillKey || c.agentName === aiDrillKey;
      if (aiInvestigateTab === 'models') return `${c.provider}/${c.usedModel}` === aiDrillKey;
      if (aiInvestigateTab === 'providers') return c.provider === aiDrillKey;
      if (aiInvestigateTab === 'modules') return c.module === aiDrillKey;
      if (aiInvestigateTab === 'consult') return c.module === 'consult' && (c.feature === aiDrillKey || c.investigationId === aiDrillKey);
      if (aiInvestigateTab === 'projects') return c.projectId === aiDrillKey;
      if (aiInvestigateTab === 'clients') return c.contactId === aiDrillKey;
      return true;
    });
  }, [ov, aiDrillKey, aiInvestigateTab]);

  const handleImportFile = async (file: File | null) => {
    if (!file || impBusy) return;
    setImpBusy(true);
    setImpPreview(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const contentBase64 = btoa(bin);
      setImpFile({ filename: file.name, contentBase64 });
      const r = await fetch('/api/finance/v3/imports/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, contentBase64 }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || tr('Falha ao ler extrato.'));
      setImpPreview(out);
    } catch (err) {
      toast(err instanceof Error ? err.message : tr('Erro ao analisar arquivo.'));
    } finally {
      setImpBusy(false);
    }
  };

  const commitImport = async () => {
    if (!impFile || impBusy) return;
    setImpBusy(true);
    try {
      const r = await fetch('/api/finance/v3/imports/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...impFile, accountId: fluxAccountFilter !== 'all' ? fluxAccountFilter : 'acc_main' }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || tr('Erro ao importar.'));
      toast(tr('Importado: {{count}} lançamento(s) ({{duplicados}} duplicados ignorados).', { count: out.inserted, duplicados: out.duplicatesSkipped }));
      setImpFile(null);
      setImpPreview(null);
      setDrawer(null);
      await loadAll(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : tr('Erro na importação.'));
    } finally {
      setImpBusy(false);
    }
  };

  const batchPaySelected = async () => {
    const eligible = filteredEntries.filter(
      (e) => selectedEntryIds.includes(e.id) && ['pending', 'partial', 'overdue', 'planned'].includes(e.status) && ['income', 'expense'].includes(e.entry_type)
    );
    if (!eligible.length) return toast(tr('Selecione lançamentos em aberto para liquidar.'));
    let okCount = 0;
    for (const e of eligible) {
      const r = await fetch(`/api/finance/v3/entries/${e.id}/payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: 'pix', note: 'Liquidação em lote' }),
      });
      if (r.ok) okCount += 1;
    }
    setSelectedEntryIds([]);
    toast(tr('{{count}} lançamento(s) liquidado(s).', { count: okCount }));
    await loadAll();
  };

  // Rentabilidade por cliente: com milhares de clientes, desenha aos poucos.
  const paginaRentab = useAosPoucos<any>(prof?.clients || [], 60, [prof, profTab]);

  // Fora do Brasil a aba Pix só aparece se já houver cobranças antigas (só leitura).
  const temPix = noBrasil || (ov?.pixCharges || []).length > 0;
  // Antes dos retornos antecipados: hook depois deles derruba a tela (React #310).
  useEffect(() => {
    if (!temPix && lancSection === 'pix') setLancSection('ledger');
    if (!noBrasil && payMethod === 'pix') setPayMethod('transfer');
  }, [temPix, noBrasil, lancSection, payMethod]);

  if (loadError) {
    return (
      <section className="trk-panel" role="alert">
        <div className="trk-empty">
          <strong>{loadError}</strong>
          <button type="button" className="btn btn-acao" onClick={() => loadAll(false)}>
            {tr('Tentar novamente')}
          </button>
        </div>
      </section>
    );
  }

  if (loading && !ov) {
    return (
      <div className="miolo trk fin3">
        <div className="bento-grid-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bento-card fin-skeleton" />
          ))}
        </div>
        <div className="fin-skeleton fin-skeleton-lg" />
      </div>
    );
  }

  const s = ov?.summary || {};
  const dre = ov?.dre || {};
  const cmp = ov?.comparison || {};
  const ai = ov?.ai || { summary: {}, byModel: [], byProvider: [], byModule: [], byAgent: [], byProject: [], byContact: [], contextBreakdown: { parts: [] }, wasteFindings: [], recentCalls: [] };
  const contacts: any[] = bootstrapData?.contacts || [];
  const suppliers: any[] = bootstrapData?.suppliers || [];
  const lowStock: any[] = bootstrapData?.dailyClose?.lowStock || [];
  const projectsList: any[] = prof?.projects || [];
  const accountsList: any[] = ov?.accounts || [];
  const cashSeries: any[] = ov?.cashflowSeries || [];
  const aiCfg = bootstrapData?.aiConfig || {};
  const hasAiKey = Boolean(aiCfg.apiKey || aiCfg.provider === 'ollama');
  const pendingReceivables = (ov?.entries || []).filter((e: any) => e.entry_type === 'income' && !['paid', 'refunded', 'canceled'].includes(e.status));
  const pendingPayables = (ov?.entries || []).filter((e: any) => e.entry_type === 'expense' && !['paid', 'refunded', 'canceled'].includes(e.status));
  const expiringContracts = (ov?.contracts || []).filter((c: any) => c.expiringSoon || c.expired);
  const cashRisk = ov?.forecast && Number(ov.forecast.projectedEndBalanceBrl) < 0;

  // Itens de ranking para Nível 2 do Consumo de IA
  const aiRankItems = (() => {
    const mapList = (arr: any[]) =>
      (arr || []).slice(0, 10).map((x) => ({
        key: x.key,
        label: x.label,
        sub: tr('{{count}} chamadas · {{tokens}} tokens', { count: x.calls, tokens: (x.inputTokens + x.outputTokens).toLocaleString('pt-BR') }),
        value: x.costBrl || x.calls,
        display: x.unavailableCalls === x.calls ? tr('Indisponível') : fmtMoney(x.costBrl, 4),
        tone: 'azul' as const,
      }));
    if (aiInvestigateTab === 'agents') return mapList(ai.byAgent);
    if (aiInvestigateTab === 'models') return mapList(ai.byModel);
    if (aiInvestigateTab === 'providers') return mapList(ai.byProvider);
    if (aiInvestigateTab === 'modules') return mapList(ai.byModule);
    if (aiInvestigateTab === 'projects') return mapList(ai.byProject);
    if (aiInvestigateTab === 'clients') return mapList(ai.byContact);
    if (aiInvestigateTab === 'consult') {
      return (ai.byFeature || [])
        .filter((f: any) => String(f.key).startsWith('consult:'))
        .map((x: any) => ({
          key: String(x.key).replace('consult:', ''),
          label: x.label,
          sub: tr('{{count}} chamadas · {{tokens}} tokens', { count: x.calls, tokens: (x.inputTokens + x.outputTokens).toLocaleString('pt-BR') }),
          value: x.costBrl || x.calls,
          display: fmtMoney(x.costBrl, 4),
          tone: 'ink' as const,
        }));
    }
    return [];
  })();

  return (
    <div className="miolo trk fin3">
      {/* Toolbar limpa e estável com 7 sub-abas + período + CTA principal */}
      <div className="trk-toolbar">
        <div className="segmentado" role="tablist" aria-label={tr('Seções do Financeiro')}>
          {(
            [
              ['visao', tr('Visão geral')],
              ['fluxo', tr('Fluxo de caixa')],
              ['lancamentos', tr('Receitas & Despesas')],
              ['contratos', `${tr('Contratos')}${(ov?.contracts || []).length ? ` (${ov.contracts.length})` : ''}`],
              ['ia', tr('Consumo de IA')],
              ['rentabilidade', tr('Rentabilidade')],
              ['fechamento', tr('Fechamento')],
            ] as [FinSubTab, string][]
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={sub === id} className={sub === id ? 'active' : ''} onClick={() => setSub(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="trk-toolbar-right">
          <div className="trk-period" role="group" aria-label={tr('Janela financeira')}>
            {[7, 30, 90].map((d) => (
              <button key={d} type="button" className={days === d ? 'on' : ''} onClick={() => setDays(d)}>
                {d}d
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-acao"
            onClick={() => {
              setShowAdvancedEntry(false);
              setDrawer('entry');
            }}
          >
            <Plus size={15} /> {tr('Novo lançamento')}
          </button>
        </div>
      </div>

      {/* ================================================================ */}
      {/* ABA 1: VISÃO GERAL — HIERARQUIA EXECUTIVA + GRÁFICO + OPERACIONAL */}
      {/* ================================================================ */}
      {sub === 'visao' && (
        <>
          <div className="bento-grid-4">
            {/* 1. Saldo Disponível (Protagonista) */}
            <article className="bento-card trk-kpi trk-kpi-ink">
              <div className="bento-head">
                <div>
                  <div className="bento-title">{tr('Saldo disponível')}</div>
                  <div className="bento-sub">{tr('{{count}} conta(s) · caixa líquido {{dias}}d', { count: accountsList.length, dias: days })}</div>
                </div>
                <span className="trk-kpi-ico"><Landmark size={15} /></span>
              </div>
              <div className="bento-big mono">{fmtMoney(s.accountsBalanceBrl ?? 0)}</div>
              <div className="trk-roas">
                <span>{tr('Fluxo realizado ({{dias}}d)', { dias: days })}</span>
                <strong className="mono">{fmtMoney(s.cashFlowNetBrl ?? 0)}</strong>
              </div>
            </article>

            {/* 2. Receita Recebida (Caixa) vs Competência */}
            <article className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">{tr('Receita recebida')}</div>
                  <div className="bento-sub">{tr('Caixa efetivo · últimos {{dias}}d', { dias: days })}</div>
                </div>
                {cmp.deltasPct?.received != null && (
                  <span className={`fin-delta mono ${cmp.deltasPct.received >= 0 ? 'is-up' : 'is-down'}`}>
                    {cmp.deltasPct.received >= 0 ? '+' : ''}
                    {cmp.deltasPct.received}%
                  </span>
                )}
              </div>
              <div className="bento-big mono">{fmtMoney(s.receivedBrl ?? 0)}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">{tr('Faturado (competência)')}</span>
                <span className="bento-meta-v mono">{fmtMoney(s.billedBrl ?? 0)}</span>
              </div>
            </article>

            {/* 3. Compromissos (A Receber & A Pagar) */}
            <article className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">{tr('A receber')}</div>
                  <div className="bento-sub">
                    {s.arOverdueBrl > 0 ? tr('{{valor}} vencido(s)', { valor: fmtMoney(s.arOverdueBrl) }) : tr('{{count}} título(s) em aberto', { count: s.arOpenCount || 0 })}
                  </div>
                </div>
                <button type="button" className="trk-icon-btn" aria-label={tr('Abrir contas a receber')} onClick={() => { setEntryFilter('ar'); setSub('lancamentos'); }}>
                  <ArrowUpRight size={14} />
                </button>
              </div>
              <div className="bento-big mono">{fmtMoney(s.arOpenBrl ?? 0)}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">{tr('A pagar em aberto')}</span>
                <span className="bento-meta-v mono">{fmtMoney(s.apOpenBrl ?? 0)}</span>
              </div>
            </article>

            {/* 4. Resultado Gerencial (Competência) + Despesas */}
            <article className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">{tr('Resultado gerencial')}</div>
                  <div className="bento-sub">
                    {tr('Margem:')} {s.operatingMarginPct != null ? `${s.operatingMarginPct}%` : tr('Indisponível')}
                  </div>
                </div>
                <span className="trk-kpi-ico"><Wallet size={15} /></span>
              </div>
              <div className="bento-big mono">{fmtMoney(s.operatingResultBrl ?? 0)}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">{tr('Despesas ({{dias}}d)', { dias: days })}</span>
                <span className="bento-meta-v mono">{fmtMoney(s.competenceExpensesBrl ?? 0)}</span>
              </div>
            </article>
          </div>

          {/* Grid Principal 8/4: Gráfico Financeiro Realizado×Previsto + Saúde & Atenção Operacional */}
          <div className="fin-main-grid">
            <section className="trk-panel">
              <div className="trk-panel-head trk-jr-toolbar">
                <div>
                  <h3>{tr('Fluxo financeiro ({{dias}}d)', { dias: days })}</h3>
                  <p>{tr('Entradas realizadas em sólido, a receber previsto em hachura diagonal e saídas pagas — sem séries inventadas.')}</p>
                </div>
                <div className="trk-inline-actions">
                  <div className="trk-period" role="group" aria-label={tr('Modo do gráfico')}>
                    <button type="button" className={chartStyle === 'bars' ? 'on' : ''} onClick={() => setChartStyle('bars')}>{tr('Barras')}</button>
                    <button type="button" className={chartStyle === 'line' ? 'on' : ''} onClick={() => setChartStyle('line')}>{tr('Curva')}</button>
                  </div>
                  <button
                    type="button"
                    className="btn btn-quieto"
                    onClick={() => openConsult(tr('Investigue este período financeiro de {{dias}} dias: saldo disponível, recebimentos pendentes, despesas e resultado gerencial.', { dias: days }))}
                  >
                    <Bot size={13} /> {tr('Investigar período')}
                  </button>
                </div>
              </div>

              <CashflowPillChart series={cashSeries} mode={chartMode} chartStyle={chartStyle} />

              <div className="fin-chart-foot">
                <div className="fin-legend">
                  <span><i className="fin-dot is-in" /> {tr('Recebido (caixa)')}</span>
                  <span><i className="fin-dot is-prev-hatch" /> {tr('A receber (previsto)')}</span>
                  <span><i className="fin-dot is-out" /> {tr('Saídas pagas')}</span>
                </div>
                {cmp.previousPeriod && (
                  <span className="fin-cmp-note mono">
                    {tr('Período anterior ({{dias}}d): Recebido {{recebido}} · Despesas {{despesas}}', { dias: days, recebido: fmtMoney(cmp.previousPeriod.receivedBrl), despesas: fmtMoney(cmp.previousPeriod.expensesBrl) })}
                  </span>
                )}
              </div>
            </section>

            <section className="trk-panel fin-health-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>{tr('Saúde & Atenção')}</h3>
                  <p>{tr('Índice de caixa e pendências reais')}</p>
                </div>
                <button type="button" className="btn btn-quieto" onClick={() => setSub('fechamento')}>
                  {tr('Fechamento')} <ArrowRight size={13} />
                </button>
              </div>

              <RadialSegmentedGauge
                value={s.healthScore ?? null}
                subtitle={
                  s.healthScore == null
                    ? tr('Aguardando movimentações para calcular índice.')
                    : s.receivedBrl === 0 && s.arOpenBrl > 0
                      ? tr('Há faturamento pendente de recebimento — confirme pagamentos reais.')
                      : s.apOverdueBrl > 0
                        ? tr('Atenção: {{valor}} em contas a pagar vencidas.', { valor: fmtMoney(s.apOverdueBrl) })
                        : tr('Caixa monitorado com base nas liquidações confirmadas.')
                }
              />

              {/* Área Operacional Agrupada (sem cards fragmentados!) */}
              <div className="fin-ops-list">
                <button type="button" className="fin-ops-row" onClick={() => { setEntryFilter('ar'); setSub('lancamentos'); }}>
                  <div>
                    <strong>{tr('Recebimentos pendentes')}</strong>
                    <span>{tr('{{count}} título(s)', { count: pendingReceivables.length })}{s.arOverdueBrl > 0 ? ` · ${tr('{{valor}} vencido(s)', { valor: fmtMoney(s.arOverdueBrl) })}` : ''}</span>
                  </div>
                  <b className="mono">{fmtMoney(s.arOpenBrl ?? 0)}</b>
                </button>

                <button type="button" className="fin-ops-row" onClick={() => { setEntryFilter('ap'); setSub('lancamentos'); }}>
                  <div>
                    <strong>{tr('Próximos pagamentos')}</strong>
                    <span>{tr('{{count}} título(s) a pagar', { count: pendingPayables.length })}</span>
                  </div>
                  <b className="mono">{fmtMoney(s.apOpenBrl ?? 0)}</b>
                </button>

                <button type="button" className="fin-ops-row" onClick={() => setSub('contratos')}>
                  <div>
                    <strong>{tr('Contratos & renovações')}</strong>
                    <span>{tr('{{count}} próximo(s) do vencimento', { count: expiringContracts.length })}</span>
                  </div>
                  <b className="mono">{tr('{{count}} ativo(s)', { count: (ov?.contracts || []).length })}</b>
                </button>

                <button type="button" className="fin-ops-row" onClick={() => setSub('ia')}>
                  <div>
                    <strong>{tr('Consumo de IA ({{dias}}d)', { dias: days })}</strong>
                    <span>{tr('{{count}} chamadas · {{tokens}} tokens', { count: s.aiCalls || 0, tokens: (s.aiTokens || 0).toLocaleString('pt-BR') })}</span>
                  </div>
                  <b className="mono">{s.aiCostBrl != null ? fmtMoney(s.aiCostBrl, 4) : tr('Sem consumo')}</b>
                </button>
              </div>
            </section>
          </div>

          {/* Composição de Despesas + Referência Macro Secundária (BCB) */}
          <div className="fin-secondary-row">
            <section className="trk-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>{tr('Distribuição de despesas ({{dias}}d)', { dias: days })}</h3>
                  <p>{tr('Categorias liquidadas e previstas, incluindo IA e mídia paga sem dupla contagem.')}</p>
                </div>
                <button type="button" className="btn btn-quieto" onClick={() => openConsult(tr('Identifique minhas maiores despesas e diga quais posso revisar.'))}>
                  <Bot size={13} /> {tr('Revisar despesas')}
                </button>
              </div>
              {(ov?.expenseBreakdown || []).length === 0 ? (
                <p className="cli-d-muted">{tr('Nenhuma despesa registrada nos últimos {{dias}} dias.', { dias: days })}</p>
              ) : (
                <HorizontalRankBars
                  items={(ov.expenseBreakdown || []).slice(0, 6).map((x: any, idx: number) => ({
                    key: x.category,
                    label: x.category ? tr(x.category) : x.category,
                    value: x.amountBrl || 0,
                    display: fmtMoney(x.amountBrl),
                    tone: idx === 0 ? 'ink' : 'azul',
                  }))}
                />
              )}
            </section>

            {/* Referência Macro (secundária, discreta, como pedido no item 3) */}
            <aside className="fin-macro-bar">
              <div className="fin-macro-head">
                <span>{noBrasil ? tr('Referência de mercado (BCB)') : tr('Referência de mercado')}</span>
                {noBrasil && (
                  <button type="button" className="btn btn-quieto" disabled={marketPulse.loading} onClick={loadMarketPulse}>
                    <RefreshCw size={12} /> {marketPulse.loading ? tr('Atualizando…') : tr('Atualizar')}
                  </button>
                )}
              </div>
              <div className="fin-macro-metrics">
                <div>
                  <span>USD / BRL</span>{/* i18n-ignore */}
                  <strong className="mono">{(noBrasil && marketPulse.usd) || (fxRates[0] ? `${simbolo()} ${Number(fxRates[0].rate).toFixed(2)}` : '—')}</strong>
                </div>
                {noBrasil && (
                  <div>
                    <span>{tr('Taxa SELIC')}</span>
                    <strong className="mono">{marketPulse.selic || '—'}</strong>
                  </div>
                )}
                <div>
                  <span>{tr('Negociado (propostas)')}</span>
                  <strong className="mono">{fmtMoney(s.negotiatedBrl ?? 0)}</strong>
                </div>
              </div>
            </aside>
          </div>
        </>
      )}

      {/* ================================================================ */}
      {/* ABA 2: FLUXO DE CAIXA — GESTÃO DIÁRIA, SALDOS & DRE GERENCIAL    */}
      {/* ================================================================ */}
      {sub === 'fluxo' && (
        <>
          <div className="fin-strip-5">
            <div className="fin-strip-cell">
              <span>{tr('Saldo inicial')}</span>
              <strong className="mono">{fmtMoney(chronologicalLedger.initialBrl)}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>{tr('+ Entradas realizadas')}</span>
              <strong className="mono is-ok">{fmtMoney(s.receivedBrl ?? 0)}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>{tr('− Saídas pagas')}</span>
              <strong className="mono">{fmtMoney(s.paidExpensesBrl ?? 0)}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>{tr('= Saldo atual')}</span>
              <strong className="mono">
                {fmtMoney(
                  fluxAccountFilter === 'all'
                    ? (s.accountsBalanceBrl ?? 0)
                    : (accountsList.find((a: any) => a.id === fluxAccountFilter)?.balanceBrl ?? 0)
                )}
              </strong>
            </div>
            <div className={`fin-strip-cell ${cashRisk ? 'is-risk' : ''}`}>
              <span>{tr('Saldo previsto (30d)')}</span>
              <strong className="mono">{fmtMoney(ov?.forecast?.projectedEndBalanceBrl ?? 0)}</strong>
            </div>
          </div>

          {cashRisk && (
            <div className="fin-risk-banner" role="alert">
              <AlertTriangle size={15} />
              <span>
                {tr('Risco de insuficiência de caixa nos próximos 30 dias: saldo projetado de')} <b className="mono">{fmtMoney(ov.forecast.projectedEndBalanceBrl)}</b> {tr('com base nos compromissos já lançados.')}
              </span>
            </div>
          )}

          <div className="fin-main-grid">
            <section className="trk-panel">
              <div className="trk-panel-head trk-jr-toolbar">
                <div>
                  <h3>{tr('Evolução & Extrato Cronológico')}</h3>
                  <p>{tr('Filtre por conta e alterne entre caixa realizado e previsto.')}</p>
                </div>
                <div className="trk-inline-actions">
                  <select className="trk-assign-select" aria-label={tr('Filtrar por conta')} value={fluxAccountFilter} onChange={(e) => setFluxAccountFilter(e.target.value)}>
                    <option value="all">{tr('Todas as contas')}</option>
                    {accountsList.map((a: any) => (
                      <option key={a.id} value={a.id}>{a.name ? tr(a.name) : a.name}</option>
                    ))}
                  </select>
                  <div className="trk-period" role="group" aria-label={tr('Realizado ou previsto')}>
                    <button type="button" className={chartMode === 'both' ? 'on' : ''} onClick={() => setChartMode('both')}>{tr('Ambos')}</button>
                    <button type="button" className={chartMode === 'realized' ? 'on' : ''} onClick={() => setChartMode('realized')}>{tr('Realizado')}</button>
                    <button type="button" className={chartMode === 'forecast' ? 'on' : ''} onClick={() => setChartMode('forecast')}>{tr('Previsto')}</button>
                  </div>
                  <button type="button" className="btn" onClick={() => setDrawer('transfer')}>
                    <ArrowLeftRight size={13} /> {tr('Transferir')}
                  </button>
                  <button type="button" className="btn" onClick={() => setDrawer('import')}>
                    <Upload size={13} /> {tr('Importar extrato')}
                  </button>
                </div>
              </div>

              <CashflowPillChart series={cashSeries} mode={chartMode} chartStyle="line" />

              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr>
                      <th>{tr('Data')}</th>
                      <th>{tr('Movimentação')}</th>
                      <th>{tr('Status')}</th>
                      <th className="r">{tr('Valor')}</th>
                      <th className="r">{tr('Saldo acum.')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {chronologicalLedger.rows.length === 0 ? (
                      <tr><td colSpan={5} className="cli-d-muted">{tr('Sem movimentações neste recorte.')}</td></tr>
                    ) : (
                      chronologicalLedger.rows.slice(0, 30).map((e: any) => {
                        const badge = dueBadge(e.due_date, e.status);
                        return (
                          <tr
                            key={e.id}
                            className="trk-tbl-row"
                            onClick={() => {
                              setTargetEntry(e);
                              setDrawer('entry_detail');
                            }}
                          >
                            <td className="mono">{fmtDate(e.paid_at || e.due_date)}</td>
                            <td>
                              <strong>{e.title}</strong>
                              <div className="trk-tbl-sub">{e.category_name ? tr(e.category_name) : e.category_name} · {ORIGIN_LABELS[e.origin_type] || e.origin_type}</div>
                            </td>
                            <td>
                              {badge && <span className={`fin-status-dot tone-${badge.tone}`}>{badge.label}</span>}
                            </td>
                            <td className={`r mono ${e.flowAmountBrl >= 0 ? 'fin-val-in' : ''}`}>
                              {e.flowAmountBrl >= 0 ? '+' : '−'} {fmtMoney(Math.abs(e.flowAmountBrl))}
                            </td>
                            <td className="r mono"><strong>{fmtMoney(e.runningBalanceBrl)}</strong></td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="fin-side-stack">
              <section className="trk-panel">
                <div className="trk-panel-head">
                  <div>
                    <h3>{tr('Contas financeiras')}</h3>
                    <p>{tr('Saldos líquidos confirmados')}</p>
                  </div>
                </div>
                <div className="trk-flat-list">
                  {accountsList.map((a: any) => (
                    <div key={a.id} className="trk-flat-item">
                      <div className="trk-flat-main">
                        <strong>{a.name ? tr(a.name) : a.name}</strong>
                        <span>{a.kind} · {a.currency}</span>
                      </div>
                      <strong className="mono">{fmtMoney(a.balanceBrl)}</strong>
                    </div>
                  ))}
                </div>
              </section>

              <section className="trk-panel">
                <div className="trk-panel-head">
                  <div>
                    <h3>{tr('DRE Gerencial ({{dias}}d)', { dias: days })}</h3>
                    <p>{tr('Competência interna · não fiscal')}</p>
                  </div>
                </div>
                <ul className="trk-cov-list">
                  <li><span>{tr('Receita bruta')}</span><strong className="mono">{fmtMoney(dre.grossRevenueBrl ?? 0)}</strong></li>
                  <li><span>{tr('(−) Deduções e estornos')}</span><strong className="mono">− {fmtMoney(dre.deductionsBrl ?? 0)}</strong></li>
                  <li><span>{tr('(=) Receita líquida')}</span><strong className="mono">{fmtMoney(dre.netRevenueBrl ?? 0)}</strong></li>
                  <li><span>{tr('(−) Custos diretos + IA')}</span><strong className="mono">− {fmtMoney(dre.directCostsBrl ?? 0)}</strong></li>
                  <li><span>{tr('(=) Margem bruta')}</span><strong className="mono">{fmtMoney(dre.grossMarginBrl ?? 0)}</strong></li>
                  <li><span>{tr('(−) Despesas operacionais')}</span><strong className="mono">− {fmtMoney(dre.operatingExpensesBrl ?? 0)}</strong></li>
                  <li><span>{tr('(=) Resultado gerencial')}</span><strong className="mono">{fmtMoney(dre.netResultBrl ?? 0)}</strong></li>
                </ul>
              </section>
            </div>
          </div>
        </>
      )}

      {/* ================================================================ */}
      {/* ABA 3: RECEITAS & DESPESAS — CENTRAL OPERACIONAL + PIX + ESTOQUE */}
      {/* ================================================================ */}
      {sub === 'lancamentos' && (
        <section className="trk-panel">
          <div className="trk-panel-head trk-jr-toolbar">
            <div className="cli-chips">
              <button type="button" className={`cli-chip ${lancSection === 'ledger' ? 'on' : ''}`} onClick={() => setLancSection('ledger')}>
                {tr('Lançamentos')} ({(ov?.entries || []).length})
              </button>
              {temPix && (
                <button type="button" className={`cli-chip ${lancSection === 'pix' ? 'on' : ''}`} onClick={() => setLancSection('pix')}>
                  {tr('Pix Real EMVCo')} ({(ov?.pixCharges || []).length})
                </button>
              )}
              <button type="button" className={`cli-chip ${lancSection === 'stock' ? 'on' : ''}`} onClick={() => setLancSection('stock')}>
                {tr('Fornecedores & Reposição')} ({lowStock.length})
              </button>
            </div>

            <div className="trk-inline-actions">
              {lancSection === 'pix' && noBrasil && (
                <>
                  <button type="button" className="btn" onClick={() => setDrawer('pix_config')}><QrCode size={14} /> {tr('Chave Pix')}</button>
                  <button type="button" className="btn btn-acao" onClick={() => setDrawer('pix_charge')}><Plus size={14} /> {tr('Nova cobrança Pix')}</button>
                </>
              )}
              {lancSection === 'stock' && (
                <button type="button" className="btn btn-acao" onClick={() => setDrawer('supplier')}><Plus size={14} /> {tr('Novo fornecedor')}</button>
              )}
            </div>
          </div>

          {lancSection === 'ledger' && (
            <>
              {/* Resumo financeiro dinâmico dos registros filtrados */}
              <div className="fin-strip-4">
                <div className="fin-strip-cell">
                  <span>{tr('Registros exibidos')}</span>
                  <strong className="mono">{filteredEntries.length}</strong>
                </div>
                <div className="fin-strip-cell">
                  <span>{tr('Saldo filtrado')}</span>
                  <strong className="mono">{fmtMoney(filteredTotals.total)}</strong>
                </div>
                <div className="fin-strip-cell">
                  <span>{tr('Liquidado')}</span>
                  <strong className="mono">{fmtMoney(filteredTotals.paid)}</strong>
                </div>
                <div className="fin-strip-cell">
                  <span>{tr('Em aberto')} {filteredTotals.overdue > 0 ? tr('(vencido {{valor}})', { valor: fmtMoney(filteredTotals.overdue) }) : ''}</span>
                  <strong className="mono">{fmtMoney(filteredTotals.open)}</strong>
                </div>
              </div>

              {/* Barra de busca, filtros e ordenação */}
              <div className="cli-filters">
                <div className="cli-chips">
                  {(
                    [
                      ['all', tr('Todos')],
                      ['ar', tr('A Receber')],
                      ['ap', tr('A Pagar')],
                      ['paid', tr('Liquidados')],
                      ['overdue', tr('Vencidos')],
                    ] as [typeof entryFilter, string][]
                  ).map(([k, lbl]) => (
                    <button key={k} type="button" className={`cli-chip ${entryFilter === k ? 'on' : ''}`} onClick={() => setEntryFilter(k)}>
                      {lbl}
                    </button>
                  ))}
                </div>

                <div className="cli-filters-right">
                  <label className="cli-search">
                    <Search size={14} />
                    <input value={entrySearch} onChange={(e) => setEntrySearch(e.target.value)} placeholder={tr('Buscar descrição ou categoria…')} />
                  </label>
                  <select className="trk-assign-select" aria-label={tr('Origem')} value={entryOriginFilter} onChange={(e) => setEntryOriginFilter(e.target.value)}>
                    <option value="all">{tr('Todas origens')}</option>
                    {Object.entries(ORIGIN_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                  <select className="trk-assign-select" aria-label={tr('Conta')} value={entryAccountFilter} onChange={(e) => setEntryAccountFilter(e.target.value)}>
                    <option value="all">{tr('Todas contas')}</option>
                    {accountsList.map((a: any) => (
                      <option key={a.id} value={a.id}>{a.name ? tr(a.name) : a.name}</option>
                    ))}
                  </select>
                  <select className="trk-assign-select" aria-label={tr('Ordenação')} value={entrySort} onChange={(e) => setEntrySort(e.target.value as any)}>
                    <option value="due_desc">{tr('Vencimento ↓')}</option>
                    <option value="due_asc">{tr('Vencimento ↑')}</option>
                    <option value="amount_desc">{tr('Maior valor')}</option>
                    <option value="amount_asc">{tr('Menor valor')}</option>
                  </select>
                </div>
              </div>

              {/* Barra contextual de seleção múltipla */}
              {selectedEntryIds.length > 0 && (
                <div className="fin-batch-bar">
                  <span><b>{selectedEntryIds.length}</b> {tr('selecionado(s)')}</span>
                  <div className="trk-inline-actions">
                    <button type="button" className="btn btn-acao" onClick={batchPaySelected}>
                      <Check size={14} /> {tr('Liquidar selecionados')}
                    </button>
                    <button type="button" className="btn btn-quieto" onClick={() => setSelectedEntryIds([])}>
                      {tr('Limpar seleção')}
                    </button>
                  </div>
                </div>
              )}

              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr>
                      <th style={{ width: 32 }}>
                        <input
                          type="checkbox"
                          aria-label={tr('Selecionar todos')}
                          checked={filteredEntries.length > 0 && selectedEntryIds.length === filteredEntries.length}
                          onChange={(e) => setSelectedEntryIds(e.target.checked ? filteredEntries.map((x: any) => x.id) : [])}
                        />
                      </th>
                      <th>{tr('Lançamento')}</th>
                      <th>{tr('Origem')}</th>
                      <th>{tr('Vencimento')}</th>
                      <th>{tr('Situação')}</th>
                      <th className="r">{tr('Valor')}</th>
                      <th className="r">{tr('Em aberto')}</th>
                      <th className="r">{tr('Ação')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEntries.length === 0 ? (
                      <tr><td colSpan={8} className="cli-d-muted">{tr('Nenhum lançamento encontrado com os filtros aplicados.')}</td></tr>
                    ) : (
                      filteredEntries.map((e: any) => {
                        const badge = dueBadge(e.due_date, e.status);
                        const isInc = e.entry_type === 'income';
                        const isSelected = selectedEntryIds.includes(e.id);
                        return (
                          <tr
                            key={e.id}
                            className={`trk-tbl-row ${isSelected ? 'is-checked' : ''}`}
                            onClick={() => {
                              setTargetEntry(e);
                              setDrawer('entry_detail');
                            }}
                          >
                            <td onClick={(ev) => ev.stopPropagation()}>
                              <input
                                type="checkbox"
                                aria-label={tr('Selecionar {{titulo}}', { titulo: e.title })}
                                checked={isSelected}
                                onChange={(ev) =>
                                  setSelectedEntryIds((prev) =>
                                    ev.target.checked ? [...prev, e.id] : prev.filter((id) => id !== e.id)
                                  )
                                }
                              />
                            </td>
                            <td>
                              <strong>{e.title}</strong>
                              <div className="trk-tbl-sub">
                                {e.category_name ? tr(e.category_name) : e.category_name}
                                {e.installment_total > 1 ? ` · ${tr('Parcela {{n}}/{{total}}', { n: e.installment_no, total: e.installment_total })}` : ''}
                              </div>
                            </td>
                            <td className="trk-tbl-sub">{ORIGIN_LABELS[e.origin_type] || e.origin_type}</td>
                            <td className="mono">{fmtDate(e.due_date)}</td>
                            <td>
                              {badge && <span className={`fin-status-dot tone-${badge.tone}`}>{badge.label}</span>}
                            </td>
                            <td className={`r mono ${isInc ? 'fin-val-in' : ''}`}>
                              <strong>{isInc ? '+' : '−'} {fmtMoney(e.amountBrl)}</strong>
                            </td>
                            <td className="r mono">{e.openBrl > 0 ? fmtMoney(e.openBrl) : '—'}</td>
                            <td className="r" onClick={(ev) => ev.stopPropagation()}>
                              {['pending', 'partial', 'overdue', 'planned'].includes(e.status) && ['income', 'expense'].includes(e.entry_type) ? (
                                <button
                                  type="button"
                                  className="btn"
                                  onClick={() => {
                                    setTargetEntry(e);
                                    setPayAmount(String(e.openBrl || e.amountBrl || ''));
                                    setPayNote('');
                                    setDrawer('pay_entry');
                                  }}
                                >
                                  {isInc ? tr('Receber') : tr('Pagar')}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-quieto"
                                  onClick={() => {
                                    setTargetEntry(e);
                                    setDrawer('entry_detail');
                                  }}
                                >
                                  {tr('Detalhes')}
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {lancSection === 'pix' && temPix && (
            <div className="trk-flat-list">
              {noBrasil && (
                <div className="trk-flat-item">
                  <div className="trk-flat-main">
                    <strong>{tr('Chave Pix EMVCo BACEN')}</strong>
                    <span>{pixCfg.key ? `${pixCfg.key} · ${pixCfg.merchantName} (${pixCfg.city})` : tr('Nenhuma chave configurada.')}</span>
                  </div>
                  <span className={`fin-status-dot tone-${pixCfg.key ? 'ok' : 'alerta'}`}>{pixCfg.key ? tr('Ativa') : tr('Pendente')}</span>
                </div>
              )}
              {noBrasil && lastGeneratedPix?.brCode && (
                <div className="trk-code">
                  <code className="mono">{lastGeneratedPix.brCode}</code>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      void copyToClipboard(lastGeneratedPix.brCode);
                      toast(tr('Pix Copia e Cola copiado.'));
                    }}
                  >
                    {tr('Copiar')}
                  </button>
                </div>
              )}
              {(ov?.pixCharges || []).length === 0 ? (
                <p className="cli-d-muted">{tr('Nenhuma cobrança Pix gerada. Um QR Code estático nunca marca pagamento sozinho — confirme somente após conferência bancária.')}</p>
              ) : (
                (ov?.pixCharges || []).map((p: any) => (
                  <div key={p.id} className="trk-flat-item">
                    <div className="trk-flat-main">
                      <strong>{p.description || tr('Cobrança Pix')} · {fmtMoney(p.amountBrl)}</strong>
                      <span className="mono">{tr('Recebido: {{valor}}', { valor: fmtMoney(p.paidBrl) })} · {p.status === 'confirmed' ? tr('Confirmado') : tr('Aguardando confirmação')} · {fmtDate(p.created_at)}</span>
                    </div>
                    {noBrasil && p.status !== 'confirmed' && p.status !== 'refunded' && (
                      <button
                        type="button"
                        className="btn btn-acao"
                        onClick={async () => {
                          const r = await fetch(`/api/finance/v3/pix-charges/${p.id}/confirm`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ source: 'manual' }),
                          });
                          if (r.ok) {
                            toast(tr('Recebimento Pix confirmado com auditoria.'));
                            await loadAll(true);
                          }
                        }}
                      >
                        {tr('Confirmar recebimento')}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {lancSection === 'stock' && (
            <div className="cli360-split-2">
              <div>
                <h4 className="fin-subhead">{tr('Alertas de estoque baixo')} ({lowStock.length})</h4>
                {lowStock.length === 0 ? (
                  <p className="cli-d-muted">{tr('Nenhum item abaixo do estoque mínimo.')}</p>
                ) : (
                  <div className="trk-flat-list">
                    {lowStock.map((p: any) => (
                      <div key={p.id} className="trk-flat-item">
                        <div className="trk-flat-main">
                          <strong>{p.name}</strong>
                          <span className="mono">{tr('Restam {{estoque}} (mín {{minimo}})', { estoque: p.stock, minimo: p.min_stock })} · {p.supplier_name || tr('Sem fornecedor')}</span>
                        </div>
                        {p.supplier_id && (
                          <button
                            type="button"
                            className="btn"
                            onClick={async () => {
                              const r = await fetch(`/api/suppliers/${p.supplier_id}/order-restock`, { method: 'POST' });
                              const out = await r.json();
                              if (out.ok) {
                                toast(out.sentViaWhatsApp ? tr('Pedido enviado para {{fornecedor}}!', { fornecedor: out.supplier }) : tr('Pedido montado para {{fornecedor}} (copiado).', { fornecedor: out.supplier }));
                                if (!out.sentViaWhatsApp && out.message) void copyToClipboard(out.message);
                              }
                            }}
                          >
                            <Truck size={14} /> {tr('Repor')}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="fin-subhead">{tr('Fornecedores cadastrados')} ({suppliers.length})</h4>
                {suppliers.length === 0 ? (
                  <p className="cli-d-muted">{tr('Nenhum fornecedor cadastrado.')}</p>
                ) : (
                  <div className="trk-flat-list">
                    {suppliers.map((sup: any) => (
                      <div key={sup.id} className="trk-flat-item">
                        <div className="trk-flat-main">
                          <strong>{sup.name}</strong>
                          <span className="mono">{sup.category ? tr(sup.category) : sup.category} · {sup.phone}</span>
                        </div>
                        <button
                          type="button"
                          className="trk-icon-btn danger"
                          aria-label={tr('Remover {{nome}}', { nome: sup.name })}
                          onClick={async () => {
                            await fetch(`/api/suppliers/${sup.id}`, { method: 'DELETE' });
                            await reloadBootstrap();
                            toast(tr('Fornecedor removido.'));
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================ */}
      {/* ABA 4: GESTÃO DE CONTRATOS                                       */}
      {/* ================================================================ */}
      {sub === 'contratos' && (
        <>
          <div className="fin-strip-5">
            <div className="fin-strip-cell">
              <span>{tr('Valor contratado')}</span>
              <strong className="mono">{fmtMoney(contractStats.totalContracted)}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>{tr('Receita recorrente mensal')}</span>
              <strong className="mono">{fmtMoney(contractStats.recurringMonthly)}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>{tr('Contratos ativos')}</span>
              <strong className="mono">{contractStats.activeCount}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>{tr('Renovações (≤ 30d)')}</span>
              <strong className="mono">{contractStats.expiringCount}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>{tr('Valores em aberto')}</span>
              <strong className="mono">{fmtMoney(contractStats.openTotal)}</strong>
            </div>
          </div>

          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>{tr('Carteira de Contratos')}</h3>
                <p>{tr('Vigência, parcelas, renovações e obrigações financeiras sem duplicar pedidos já vinculados.')}</p>
              </div>
              <div className="trk-inline-actions">
                {(ov?.contracts || []).length > 0 && (
                  <button type="button" className="btn btn-quieto" onClick={() => openConsult(tr('Quais contratos vencem nos próximos 30 dias e qual a receita recorrente comprometida?'))}>
                    <Bot size={13} /> {tr('Analisar renovações')}
                  </button>
                )}
                <button type="button" className="btn btn-acao" onClick={() => setDrawer('contract')}>
                  <Plus size={14} /> {tr('Novo contrato')}
                </button>
              </div>
            </div>

            {!(ov?.contracts || []).length ? (
              <div className="fin-empty-rich">
                <span className="fin-empty-ico"><FileText size={20} /></span>
                <h4>{tr('Central de contratos pronta')}</h4>
                <p>{tr('Cadastre contratos de clientes ou fornecedores para acompanhar vigência, gerar parcelas automáticas em Receitas & Despesas e receber alertas antes do vencimento.')}</p>
                <button type="button" className="btn btn-acao" onClick={() => setDrawer('contract')}>
                  <Plus size={14} /> {tr('Cadastrar primeiro contrato')}
                </button>
              </div>
            ) : (
              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr>
                      <th>{tr('Contrato')}</th>
                      <th>{tr('Vigência')}</th>
                      <th className="r">{tr('Recorrente')}</th>
                      <th className="r">{tr('Total')}</th>
                      <th className="r">{tr('Em aberto')}</th>
                      <th>{tr('Situação')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(ov?.contracts || []).map((c: any) => (
                      <tr
                        key={c.id}
                        className="trk-tbl-row"
                        onClick={() => {
                          setTargetContract(c);
                          setDrawer('contract_detail');
                        }}
                      >
                        <td>
                          <strong>{c.title}</strong>
                          <div className="trk-tbl-sub">
                            {c.kind === 'supplier' ? tr('Fornecedor') : tr('Cliente')}: {c.counterpartyName} · {c.installments}x ({c.periodicity})
                          </div>
                        </td>
                        <td className="mono">{fmtDate(c.start_date)} → {fmtDate(c.end_date)}</td>
                        <td className="r mono">{fmtMoney(c.recurringBrl)}</td>
                        <td className="r mono"><strong>{fmtMoney(c.totalBrl)}</strong></td>
                        <td className="r mono">{fmtMoney(c.openBrl)}</td>
                        <td>
                          <span className={`fin-status-dot tone-${c.expired || c.expiringSoon ? 'alerta' : c.status === 'active' ? 'ok' : 'muted'}`}>
                            {c.expired ? tr('Vencido') : c.expiringSoon ? tr('Renovar ≤30d') : c.status === 'active' ? tr('Ativo') : c.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* ================================================================ */}
      {/* ABA 5: CONSUMO DE IA — 3 NÍVEIS + ESTADO VAZIO EXECUTIVO         */}
      {/* ================================================================ */}
      {sub === 'ia' && (
        <>
          <div className="fin-ai-topbar">
            <div>
              <h3>{tr('Observabilidade & Custos de IA')}</h3>
              <p>{tr('Monitoramento centralizado de agentes, Consulta, documentos e automações — sem armazenar prompts privados.')}</p>
            </div>
            <div className="trk-inline-actions">
              <button type="button" className="btn" onClick={() => setDrawer('budget')}>
                <ShieldAlert size={14} /> {tr('Orçamentos')} ({(ov?.budgets || []).length})
              </button>
              <button type="button" className="btn" onClick={() => setDrawer('prices')}>
                <SlidersHorizontal size={14} /> {tr('Tabela de preços')} ({aiPrices.length})
              </button>
            </div>
          </div>

          {/* ESTADO SEM CONSUMO — Executivo, limpo e útil (sem tabela técnica gigante!) */}
          {(ai.summary.totalCalls || 0) === 0 ? (
            <div className="fin-main-grid">
              <section className="trk-panel fin-ai-empty-hero">
                <span className="fin-empty-ico"><Cpu size={22} /></span>
                <h3>{tr('Telemetria de IA ativa e aguardando a primeira execução')}</h3>
                <p>
                  {tr('Todas as chamadas de LLM feitas pelos agentes de WhatsApp, pela Consulta, por propostas e pela geração de documentos A4 são medidas automaticamente aqui — incluindo tokens de entrada, saída, cache, retries e custo estimado em reais.')}
                </p>

                <div className="fin-ai-checklist">
                  <div className="fin-ai-check-item">
                    <strong>{tr('Provedor configurado')}</strong>
                    <span>
                      {hasAiKey
                        ? tr('{{provedor}} · modelo {{modelo}}', { provedor: PROVIDER_NAMES[aiCfg.provider] || aiCfg.provider, modelo: aiCfg.model || tr('padrão') })
                        : tr('Nenhuma chave BYOK conectada no momento (modo local ativo)')}
                    </span>
                  </div>
                  <div className="fin-ai-check-item">
                    <strong>{tr('O que será rastreado automaticamente')}</strong>
                    <span>{tr('Agentes de atendimento · Consulta & Reasoner · Propostas & Contratos A4 · Classificação operacional')}</span>
                  </div>
                  <div className="fin-ai-check-item">
                    <strong>{tr('Precificação & Privacidade')}</strong>
                    <span>{tr('{{count}} tarifas versionadas prontas (OpenAI, Anthropic, Gemini, Grok, Ollama) · chaves e mensagens privadas nunca são gravadas no log financeiro.', { count: aiPrices.length })}</span>
                  </div>
                </div>

                <div className="trk-inline-actions">
                  {openConnections && (
                    <button type="button" className="btn btn-acao" onClick={openConnections}>
                      <Settings2 size={14} /> {hasAiKey ? tr('Revisar provedor em Conexões') : tr('Conectar provedor de IA em Conexões')}
                    </button>
                  )}
                  <button type="button" className="btn" onClick={() => setDrawer('budget')}>
                    <Plus size={14} /> {tr('Definir orçamento mensal de IA')}
                  </button>
                </div>
              </section>

              <section className="trk-panel">
                <div className="trk-panel-head">
                  <div>
                    <h3>{tr('Orçamentos & Limites')}</h3>
                    <p>{tr('Alertas em 50%, 80%, 100% e bloqueio opcional')}</p>
                  </div>
                </div>
                {(ov?.budgets || []).length === 0 ? (
                  <p className="cli-d-muted">{tr('Nenhum orçamento definido ainda. Você pode criar um teto global de IA, por agente ou para a Consulta.')}</p>
                ) : (
                  <div className="trk-flat-list">
                    {(ov?.budgets || []).map((b: any) => (
                      <div key={b.id} className="trk-flat-item">
                        <div className="trk-flat-main">
                          <strong>{b.scope_label}</strong>
                          <span className="mono">{fmtMoney(b.spentBrl)} / {fmtMoney(b.limitBrl)} · {b.enforceBlock ? tr('Bloqueio ativo') : tr('Alerta')}</span>
                        </div>
                        <button
                          type="button"
                          className="trk-icon-btn danger"
                          aria-label={tr('Remover orçamento {{nome}}', { nome: b.scope_label })}
                          onClick={async () => {
                            await fetch(`/api/finance/v3/ai/budgets/${b.id}`, { method: 'DELETE' });
                            await loadAll(true);
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          ) : (
            /* ESTADO COM CONSUMO — 3 NÍVEIS CLAROS */
            <>
              {/* Nível 1: Visão Executiva */}
              <div className="bento-grid-4">
                <article className="bento-card trk-kpi trk-kpi-ink">
                  <div className="bento-head">
                    <div>
                      <div className="bento-title">{tr('Custo total de IA ({{dias}}d)', { dias: days })}</div>
                      <div className="bento-sub">{tr('Hoje: {{valor}}', { valor: fmtMoney(ai.summary.dailyCostBrl || 0, 4) })}</div>
                    </div>
                    {cmp.deltasPct?.aiCost != null && (
                      <span className="fin-delta-dark mono">{cmp.deltasPct.aiCost >= 0 ? '+' : ''}{cmp.deltasPct.aiCost}%</span>
                    )}
                  </div>
                  <div className="bento-big mono">{ai.summary.totalCostBrl != null ? fmtMoney(ai.summary.totalCostBrl, 4) : tr('Indisponível')}</div>
                  <div className="trk-roas">
                    <span>{tr('Custo médio / chamada')}</span>
                    <strong className="mono">{ai.summary.avgCostPerCallBrl != null ? fmtMoney(ai.summary.avgCostPerCallBrl, 5) : '—'}</strong>
                  </div>
                </article>

                <article className="bento-card trk-kpi">
                  <div className="bento-head">
                    <div>
                      <div className="bento-title">{tr('Tokens consumidos')}</div>
                      <div className="bento-sub">{tr('Cache lido: {{tokens}}', { tokens: (ai.summary.cacheReadTokens || 0).toLocaleString('pt-BR') })}</div>
                    </div>
                    <span className="trk-kpi-ico"><Layers size={15} /></span>
                  </div>
                  <div className="bento-big mono">{(ai.summary.totalTokens || 0).toLocaleString('pt-BR')}</div>
                  <div className="bento-meta-row">
                    <span className="bento-meta-k">{tr('Entrada / Saída')}</span>
                    <span className="bento-meta-v mono">{(ai.summary.inputTokens || 0).toLocaleString('pt-BR')} / {(ai.summary.outputTokens || 0).toLocaleString('pt-BR')}</span>
                  </div>
                </article>

                <article className="bento-card trk-kpi">
                  <div className="bento-head">
                    <div>
                      <div className="bento-title">{tr('Execuções')}</div>
                      <div className="bento-sub">{tr('Local: {{local}} · Sem tarifa: {{semTarifa}}', { local: ai.summary.localInfraCalls || 0, semTarifa: ai.summary.unavailableCount || 0 })}</div>
                    </div>
                    <span className="trk-kpi-ico"><Cpu size={15} /></span>
                  </div>
                  <div className="bento-big mono">{(ai.summary.totalCalls || 0).toLocaleString('pt-BR')}</div>
                  <div className="bento-meta-row">
                    <span className="bento-meta-k">{tr('Erros / Retries')}</span>
                    <span className="bento-meta-v mono">{ai.summary.errorCalls || 0} / {ai.summary.totalRetries || 0}</span>
                  </div>
                </article>

                <article className="bento-card trk-kpi">
                  <div className="bento-head">
                    <div>
                      <div className="bento-title">{tr('Orçamento & Estimativa')}</div>
                      <div className="bento-sub">{tr('{{count}} limite(s) ativo(s)', { count: (ov?.budgets || []).length })}</div>
                    </div>
                    <span className="trk-kpi-ico"><ShieldAlert size={15} /></span>
                  </div>
                  <div className="bento-big mono">
                    {(ov?.budgets || [])[0] ? `${(ov.budgets[0].pct ?? 0)}%` : fmtMoney(ai.summary.estimatedCostBrl || 0, 4)}
                  </div>
                  <div className="bento-meta-row">
                    <span className="bento-meta-k">{tr('Confirmado provedor')}</span>
                    <span className="bento-meta-v mono">{fmtMoney(ai.summary.confirmedCostBrl || 0, 4)}</span>
                  </div>
                </article>
              </div>

              {/* Nível 2: Investigação do Consumo */}
              <div className="fin-main-grid">
                <section className="trk-panel">
                  <div className="trk-panel-head trk-jr-toolbar">
                    <div className="cli-chips">
                      {(
                        [
                          ['agents', tr('Agentes')],
                          ['models', tr('Modelos')],
                          ['providers', tr('Provedores')],
                          ['modules', tr('Módulos')],
                          ['consult', tr('Consulta')],
                          ['projects', tr('Projetos')],
                          ['clients', tr('Clientes')],
                        ] as [typeof aiInvestigateTab, string][]
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          className={`cli-chip ${aiInvestigateTab === k ? 'on' : ''}`}
                          onClick={() => {
                            setAiInvestigateTab(k);
                            setAiDrillKey(null);
                          }}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <button type="button" className="btn btn-quieto" onClick={() => openConsult(tr('Por que meu gasto com IA está nesse nível? Aponte os maiores ofensores por agente, modelo e contexto.'))}>
                      <Bot size={13} /> {tr('Explicar consumo')}
                    </button>
                  </div>

                  {aiRankItems.length === 0 ? (
                    <p className="cli-d-muted">{tr('Sem consumo registrado nesta dimensão nos últimos {{dias}} dias.', { dias: days })}</p>
                  ) : (
                    <HorizontalRankBars items={aiRankItems} onSelect={(k) => setAiDrillKey(aiDrillKey === k ? null : k)} />
                  )}
                </section>

                <section className="trk-panel">
                  <div className="trk-panel-head">
                    <div>
                      <h3>{tr('Contexto & Desperdícios')}</h3>
                      <p>{tr('Decomposição estimada localmente (não oficial do provedor).')}</p>
                    </div>
                  </div>
                  {(ai.contextBreakdown?.parts || []).length > 0 && (
                    <HorizontalRankBars
                      items={(ai.contextBreakdown.parts || []).slice(0, 6).map((p: any) => ({
                        key: p.part,
                        label: p.part,
                        value: p.tokens,
                        display: `${p.sharePct}% · ${p.tokens.toLocaleString('pt-BR')} tok`,
                        tone: 'ink',
                      }))}
                    />
                  )}
                  {(ai.wasteFindings || []).length > 0 && (
                    <div className="trk-flat-list">
                      {(ai.wasteFindings || []).map((w: any) => (
                        <div key={w.id} className="trk-flat-leak">
                          <strong><AlertTriangle size={14} /> {w.title}</strong>
                          <p>{w.evidence}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {/* Nível 3: Detalhamento até a chamada individual */}
              <section className="trk-panel">
                <div className="trk-panel-head">
                  <div>
                    <h3>
                      {tr('Chamadas individuais')} ({aiCallsFiltered.length})
                      {aiDrillKey ? ` · ${tr('filtro: {{filtro}}', { filtro: aiDrillKey })}` : ''}
                    </h3>
                    <p>{tr('Clique em qualquer execução para abrir o raio-X de tokens, latência, retries e contexto.')}</p>
                  </div>
                  {aiDrillKey && (
                    <button type="button" className="btn btn-quieto" onClick={() => setAiDrillKey(null)}>
                      {tr('Limpar filtro')}
                    </button>
                  )}
                </div>
                <div className="trk-table-wrap">
                  <table className="trk-tbl">
                    <thead>
                      <tr><th>{tr('Data')}</th><th>{tr('Módulo')}</th><th>{tr('Modelo')}</th><th>{tr('Agente / Contato')}</th><th className="r">{tr('Tokens')}</th><th className="r">{tr('Custo')}</th><th>{tr('Status')}</th></tr>
                    </thead>
                    <tbody>
                      {aiCallsFiltered.slice(0, 25).map((c: any) => (
                        <tr
                          key={c.id}
                          className="trk-tbl-row"
                          onClick={() => {
                            setSelectedAiCall(c);
                            setDrawer('ai_call_detail');
                          }}
                        >
                          <td className="mono">{fmtDate(c.createdAt)}</td>
                          <td><strong>{c.module}</strong> · {c.feature}</td>
                          <td className="mono">{c.provider}/{c.usedModel}</td>
                          <td>{c.agentName || c.contactName || '—'}</td>
                          <td className="r mono">{(c.inputTokens + c.outputTokens).toLocaleString('pt-BR')}</td>
                          <td className="r mono">{c.costBrl != null ? fmtMoney(c.costBrl, 4) : c.billingMode === 'local_infra' ? tr('Infra local') : tr('Indisponível')}</td>
                          <td><span className={`fin-status-dot tone-${c.status === 'ok' ? 'ok' : 'alerta'}`}>{c.status}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </>
      )}

      {/* ================================================================ */}
      {/* ABA 6: RENTABILIDADE — CLIENTES, AGENTES, CAMPANHAS & PROJETOS   */}
      {/* ================================================================ */}
      {sub === 'rentabilidade' && (
        <section className="trk-panel">
          <div className="trk-panel-head trk-jr-toolbar">
            <div className="cli-chips">
              {(
                [
                  ['clients', `${tr('Clientes')} (${(prof?.clients || []).length})`],
                  ['agents', `${tr('Agentes')} (${(prof?.agents || []).length})`],
                  ['campaigns', `${tr('Campanhas')} (${(prof?.campaigns || []).length})`],
                  ['projects', `${tr('Projetos')} (${projectsList.length})`],
                ] as [typeof profTab, string][]
              ).map(([k, lbl]) => (
                <button key={k} type="button" className={`cli-chip ${profTab === k ? 'on' : ''}`} onClick={() => setProfTab(k)}>
                  {lbl}
                </button>
              ))}
            </div>
            <div className="trk-inline-actions">
              {profTab === 'projects' && (
                <button type="button" className="btn btn-acao" onClick={() => setDrawer('project')}>
                  <Plus size={14} /> {tr('Novo projeto')}
                </button>
              )}
              <button
                type="button"
                className="btn btn-quieto"
                onClick={() => {
                  const prompts = {
                    clients: tr('Analise a rentabilidade em clientes nos últimos {{dias}} dias e destaque margens baixas ou custos desproporcionais.', { dias: days }),
                    agents: tr('Analise a rentabilidade em agentes nos últimos {{dias}} dias e destaque margens baixas ou custos desproporcionais.', { dias: days }),
                    campaigns: tr('Analise a rentabilidade em campanhas nos últimos {{dias}} dias e destaque margens baixas ou custos desproporcionais.', { dias: days }),
                    projects: tr('Analise a rentabilidade em projetos nos últimos {{dias}} dias e destaque margens baixas ou custos desproporcionais.', { dias: days }),
                  };
                  openConsult(prompts[profTab]);
                }}
              >
                <Bot size={13} /> {({ clients: tr('Analisar clientes'), agents: tr('Analisar agentes'), campaigns: tr('Analisar campanhas'), projects: tr('Analisar projetos') } as Record<string, string>)[profTab]}
              </button>
            </div>
          </div>

          {profTab === 'clients' && (
            !(prof?.clients || []).length ? (
              <p className="cli-d-muted">{tr('Sem clientes com receita ou consumo de IA no período.')}</p>
            ) : (
              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr><th>{tr('Cliente')}</th><th>{tr('Origem')}</th><th className="r">{tr('Receita')}</th><th className="r">{tr('Recebido')}</th><th className="r">{tr('Custos + IA')}</th><th className="r">{tr('Contribuição')}</th><th className="r">{tr('Margem')}</th></tr>
                  </thead>
                  <tbody>
                    {paginaRentab.itens.map((c: any) => (
                      <tr key={c.contactId} className="trk-tbl-row" onClick={() => { setSelectedProfEntity({ kind: 'client', item: c }); setDrawer('prof_detail'); }}>
                        <td><strong>{c.name}</strong></td>
                        <td className="trk-tbl-sub">
                          {c.originSource ? `${String(c.originSource).charAt(0).toUpperCase()}${String(c.originSource).slice(1)}` : tr('Sem origem')}
                        </td>
                        <td className="r mono">{fmtMoney(c.revenueBrl)}</td>
                        <td className="r mono">{fmtMoney(c.receivedBrl)}</td>
                        <td className="r mono">{fmtMoney(c.totalCostBrl)}</td>
                        <td className="r mono"><strong>{fmtMoney(c.netContributionBrl)}</strong></td>
                        <td className="r mono">{c.marginPct != null ? `${c.marginPct}%` : tr('Indisponível')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <MaisItens resta={paginaRentab.resta} total={paginaRentab.total} passo={paginaRentab.passo} onMais={paginaRentab.mais} />
              </div>
            )
          )}

          {profTab === 'agents' && (
            <div className="trk-table-wrap">
              <table className="trk-tbl">
                <thead>
                  <tr><th>{tr('Agente')}</th><th className="r">{tr('Atendimentos')}</th><th className="r">{tr('Qualificados')}</th><th className="r">{tr('Chamadas IA')}</th><th className="r">{tr('Custo IA')}</th><th className="r">{tr('Receita assoc.')}</th></tr>
                </thead>
                <tbody>
                  {(prof?.agents || []).map((a: any) => (
                    <tr key={a.agentId} className="trk-tbl-row" onClick={() => { setSelectedProfEntity({ kind: 'agent', item: a }); setDrawer('prof_detail'); }}>
                      <td><strong>{a.agentName}</strong><div className="trk-tbl-sub">{a.role || tr('Agente')}</div></td>
                      <td className="r mono">{a.attendances}</td>
                      <td className="r mono">{a.qualifiedLeads}</td>
                      <td className="r mono">{a.calls}</td>
                      <td className="r mono">{fmtMoney(a.costBrl, 4)}</td>
                      <td className="r mono"><strong>{fmtMoney(a.associatedRevenueBrl)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {profTab === 'campaigns' && (
            !(prof?.campaigns || []).length ? (
              <div className="fin-empty-rich">
                <h4>{tr('Nenhuma campanha cadastrada no Rastreamento')}</h4>
                <p>{tr('Assim que uma campanha for criada ou um relatório CSV/XLSX/PDF for importado no Rastreamento, o cruzamento de Mídia + IA × Receita aparece aqui separando ROAS de margem real.')}</p>
              </div>
            ) : (
              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr><th>{tr('Campanha')}</th><th className="r">{tr('Mídia')}</th><th className="r">{tr('IA')}</th><th className="r">{tr('Receita atrib.')}</th><th className="r">{tr('ROAS')}</th><th className="r">{tr('Margem contrib.')}</th></tr>
                  </thead>
                  <tbody>
                    {(prof?.campaigns || []).map((c: any) => (
                      <tr key={c.campaignId} className="trk-tbl-row" onClick={() => { setSelectedProfEntity({ kind: 'campaign', item: c }); setDrawer('prof_detail'); }}>
                        <td><strong>{c.name}</strong><div className="trk-tbl-sub">{c.provider} · {tr('{{leads}} leads · {{vendas}} vendas', { leads: c.leads, vendas: c.sales })}</div></td>
                        <td className="r mono">{fmtMoney(c.mediaSpendBrl)}</td>
                        <td className="r mono">{fmtMoney(c.aiCostBrl, 4)}</td>
                        <td className="r mono">{fmtMoney(c.attributedRevenueBrl)}</td>
                        <td className="r mono">{c.roas != null ? `${c.roas}x` : '—'}</td>
                        <td className="r mono"><strong>{fmtMoney(c.contributionMarginBrl)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {profTab === 'projects' && (
            !projectsList.length ? (
              <div className="fin-empty-rich">
                <h4>{tr('Nenhum projeto ou centro de custo')}</h4>
                <p>{tr('Agrupe receitas, despesas diretas, consumo de IA e rateios explícitos para acompanhar a margem individual de cada projeto.')}</p>
                <button type="button" className="btn btn-acao" onClick={() => setDrawer('project')}>
                  <Plus size={14} /> {tr('Novo projeto')}
                </button>
              </div>
            ) : (
              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr><th>{tr('Projeto')}</th><th className="r">{tr('Receita')}</th><th className="r">{tr('Desp. Diretas')}</th><th className="r">{tr('IA')}</th><th className="r">{tr('Rateio')}</th><th className="r">{tr('Resultado')}</th><th className="r">{tr('Margem')}</th></tr>
                  </thead>
                  <tbody>
                    {projectsList.map((p: any) => (
                      <tr key={p.id} className="trk-tbl-row" onClick={() => { setSelectedProfEntity({ kind: 'project', item: p }); setDrawer('prof_detail'); }}>
                        <td><strong>{p.name}</strong><div className="trk-tbl-sub">{p.contactName || p.allocation_rule}</div></td>
                        <td className="r mono">{fmtMoney(p.revenueBrl)}</td>
                        <td className="r mono">{fmtMoney(p.directExpensesBrl)}</td>
                        <td className="r mono">{fmtMoney(p.aiCostBrl, 4)}</td>
                        <td className="r mono">{fmtMoney(p.sharedAllocatedBrl)}</td>
                        <td className="r mono"><strong>{fmtMoney(p.profitBrl)}</strong></td>
                        <td className="r mono">{p.marginPct != null ? `${p.marginPct}%` : tr('Indisponível')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </section>
      )}

      {/* ================================================================ */}
      {/* ABA 7: FECHAMENTO — PRÉVIA EXECUTIVA DE RELATÓRIO + AUDITORIA    */}
      {/* ================================================================ */}
      {sub === 'fechamento' && (
        <div className="fin-main-grid">
          <section className="trk-panel fin-report-sheet">
            <div className="fin-report-head">
              <div>
                <span className="proposal-kicker">{tr('REVISÃO DE FECHAMENTO · ÚLTIMOS {{dias}} DIAS', { dias: days })}</span>
                <h3>{tr('Relatório Financeiro Gerencial')}</h3>
                <p>{tr('Emitido em {{data}}', { data: fmtDate(ov?.asOf) })} · {bootstrapData?.workspaceProfile?.businessName || 'ZapFlow OS'}</p>
              </div>
              <button type="button" className="btn btn-acao" onClick={openExecutiveReport}>
                <Printer size={14} /> {tr('Exportar PDF A4')}
              </button>
            </div>

            <div className="fin-strip-4">
              <div className="fin-strip-cell">
                <span>{tr('Recebido (caixa)')}</span>
                <strong className="mono">{fmtMoney(s.receivedBrl ?? 0)}</strong>
              </div>
              <div className="fin-strip-cell">
                <span>{tr('Pago (caixa)')}</span>
                <strong className="mono">{fmtMoney(s.paidExpensesBrl ?? 0)}</strong>
              </div>
              <div className="fin-strip-cell">
                <span>{tr('Resultado gerencial')}</span>
                <strong className="mono">{fmtMoney(s.operatingResultBrl ?? 0)}</strong>
              </div>
              <div className="fin-strip-cell">
                <span>{tr('Pendências (a receber)')}</span>
                <strong className="mono">{fmtMoney(s.arOpenBrl ?? 0)}</strong>
              </div>
            </div>

            <div className="cli360-split-2">
              <div>
                <h4 className="fin-subhead">{tr('Demonstrativo Gerencial')}</h4>
                <ul className="trk-cov-list">
                  <li><span>{tr('Receita bruta')}</span><strong className="mono">{fmtMoney(dre.grossRevenueBrl ?? 0)}</strong></li>
                  <li><span>{tr('Deduções / estornos')}</span><strong className="mono">− {fmtMoney(dre.deductionsBrl ?? 0)}</strong></li>
                  <li><span>{tr('Custos diretos + IA')}</span><strong className="mono">− {fmtMoney(dre.directCostsBrl ?? 0)}</strong></li>
                  <li><span>{tr('Despesas operacionais')}</span><strong className="mono">− {fmtMoney(dre.operatingExpensesBrl ?? 0)}</strong></li>
                  <li><span>{tr('Resultado líquido gerencial')}</span><strong className="mono">{fmtMoney(dre.netResultBrl ?? 0)}</strong></li>
                </ul>
              </div>
              <div>
                <h4 className="fin-subhead">{tr('Pendências para revisar antes de fechar')}</h4>
                <ul className="trk-cov-list">
                  <li><span>{tr('Títulos a receber em aberto')}</span><strong className="mono">{s.arOpenCount || 0} ({fmtMoney(s.arOpenBrl ?? 0)})</strong></li>
                  <li><span>{tr('Títulos a pagar em aberto')}</span><strong className="mono">{s.apOpenCount || 0} ({fmtMoney(s.apOpenBrl ?? 0)})</strong></li>
                  <li><span>{tr('Contratos vencendo (≤ 30d)')}</span><strong className="mono">{expiringContracts.length}</strong></li>
                  <li><span>{tr('Custo de IA apurado')}</span><strong className="mono">{s.aiCostBrl != null ? fmtMoney(s.aiCostBrl, 4) : tr('Sem consumo')}</strong></li>
                  <li><span>{tr('Itens de estoque baixo')}</span><strong className="mono">{lowStock.length}</strong></li>
                </ul>
              </div>
            </div>

            <form
              className="cli360-task-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!closePhone.trim()) return;
                const r = await fetch('/api/daily-close/send', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ phone: closePhone }),
                });
                const out = await r.json();
                toast(out.ok ? (out.sentViaWhatsApp ? tr('Fechamento enviado no WhatsApp!') : tr('Resumo preparado (WhatsApp desconectado).')) : out.error || tr('Erro ao enviar.'));
              }}
            >
              <input className="input mono" value={closePhone} onChange={(e) => setClosePhone(e.target.value)} placeholder={tr('Enviar resumo no WhatsApp (ex.: 5511999990000)')} />
              <button type="submit" className="btn"><Send size={14} /> {tr('Enviar resumo')}</button>
            </form>
          </section>

          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>{tr('Auditoria financeira')}</h3>
                <p>{tr('Alterações registradas')} ({auditLogs.length})</p>
              </div>
            </div>
            <div className="trk-flat-list">
              {auditLogs.length === 0 ? (
                <p className="cli-d-muted">{tr('Nenhuma alteração auditada ainda.')}</p>
              ) : (
                auditLogs.slice(0, 14).map((l: any) => (
                  <div key={l.id} className="trk-flat-item">
                    <div className="trk-flat-main">
                      <strong>{l.entity_type} · {l.action}</strong>
                      <span className="mono">{l.actor} · {fmtDate(l.created_at)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* ================================================================ */}
      {/* DRAWERS CONTEXTUAIS (FORMULÁRIOS E DETALHES RECOLHIDOS)          */}
      {/* ================================================================ */}
      {drawer && (
        <div className="proposal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setDrawer(null)}>
          <div className="proposal-drawer">
            <div className="proposal-drawer-head">
              <div>
                <p className="proposal-kicker">{tr('FINANCEIRO')}</p>
                <h3>
                  {drawer === 'entry' && tr('Novo lançamento')}
                  {drawer === 'entry_detail' && (targetEntry?.title || tr('Detalhes do lançamento'))}
                  {drawer === 'transfer' && tr('Transferência entre contas')}
                  {drawer === 'import' && tr('Importar extrato (CSV, XLSX, OFX)')}
                  {drawer === 'contract' && tr('Novo contrato')}
                  {drawer === 'contract_detail' && (targetContract?.title || tr('Detalhes do contrato'))}
                  {drawer === 'project' && tr('Novo projeto / centro de custo')}
                  {drawer === 'budget' && tr('Orçamentos e limites')}
                  {drawer === 'prices' && tr('Tabela de preços versionada de IA')}
                  {drawer === 'price_add' && tr('Atualizar tarifa de IA')}
                  {drawer === 'ai_call_detail' && tr('Raio-X da chamada de IA')}
                  {drawer === 'prof_detail' && tr('Análise de rentabilidade')}
                  {drawer === 'pix_config' && tr('Chave Pix Real (EMVCo)')}
                  {drawer === 'pix_charge' && tr('Nova cobrança Pix EMVCo')}
                  {drawer === 'supplier' && tr('Novo fornecedor')}
                  {drawer === 'pay_entry' && tr('Registrar pagamento')}
                  {drawer === 'refund_entry' && tr('Registrar estorno')}
                </h3>
              </div>
              <button type="button" aria-label={tr('Fechar')} onClick={() => setDrawer(null)}>
                <X size={20} />
              </button>
            </div>

            {/* Novo Lançamento — Progressivo (Simples primeiro, Avançado expansível!) */}
            {drawer === 'entry' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch('/api/finance/v3/entries', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      ...entryForm,
                      amount: Number(entryForm.amount),
                      installments: Number(entryForm.installments || 1),
                      recurrence_count: Number(entryForm.recurrence_count || 3),
                      project_id: entryForm.project_id || null,
                    }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || tr('Erro ao lançar.'));
                  toast(tr('Salvo: {{count}} lançamento(s).', { count: out.entries.length }));
                  setDrawer(null);
                  setEntryForm({ ...entryForm, title: '', amount: '' });
                  await loadAll(true);
                }}
              >
                <div className="sys-form-grid">
                  <label>
                    {tr('Tipo')}
                    <select value={entryForm.entry_type} onChange={(e) => setEntryForm({ ...entryForm, entry_type: e.target.value })}>
                      <option value="expense">{tr('Despesa (A Pagar)')}</option>
                      <option value="income">{tr('Receita (A Receber)')}</option>
                    </select>
                  </label>
                  <label>
                    {tr('Situação')}
                    <select value={entryForm.status} onChange={(e) => setEntryForm({ ...entryForm, status: e.target.value })}>
                      <option value="pending">{tr('Em aberto')}</option>
                      <option value="paid">{tr('Já liquidado')}</option>
                      <option value="planned">{tr('Previsto')}</option>
                    </select>
                  </label>
                </div>
                <label>
                  {tr('Descrição')}
                  <input required value={entryForm.title} onChange={(e) => setEntryForm({ ...entryForm, title: e.target.value })} placeholder={tr('Ex.: Servidor VPS, OpenAI API, Mensalidade')} />
                </label>
                <div className="sys-form-grid">
                  <label>
                    {tr('Valor (R$)')}
                    <input required type="number" min="0.01" step="0.01" className="mono" value={entryForm.amount} onChange={(e) => setEntryForm({ ...entryForm, amount: e.target.value })} />
                  </label>
                  <label>
                    {tr('Vencimento')}
                    <input required type="date" className="mono" value={entryForm.due_date} onChange={(e) => setEntryForm({ ...entryForm, due_date: e.target.value })} />
                  </label>
                </div>

                <button type="button" className="btn btn-quieto" onClick={() => setShowAdvancedEntry((v) => !v)}>
                  {showAdvancedEntry ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  {showAdvancedEntry ? tr('Ocultar opções avançadas') : tr('Opções avançadas (categoria, conta, parcelas, recorrência)')}
                </button>

                {showAdvancedEntry && (
                  <>
                    <div className="sys-form-grid">
                      <label>
                        {tr('Categoria')}
                        <select value={entryForm.category_name} onChange={(e) => setEntryForm({ ...entryForm, category_name: e.target.value })}>
                          {(ov?.categories || []).map((c: any) => <option key={c.id} value={c.name}>{c.name ? tr(c.name) : c.name}</option>)}
                        </select>
                      </label>
                      <label>
                        {tr('Conta')}
                        <select value={entryForm.account_id} onChange={(e) => setEntryForm({ ...entryForm, account_id: e.target.value })}>
                          {accountsList.map((a: any) => <option key={a.id} value={a.id}>{a.name ? tr(a.name) : a.name}</option>)}
                        </select>
                      </label>
                    </div>
                    <div className="sys-form-grid">
                      <label>
                        {tr('Parcelas')}
                        <input type="number" min="1" max="48" className="mono" value={entryForm.installments} onChange={(e) => setEntryForm({ ...entryForm, installments: e.target.value })} />
                      </label>
                      <label>
                        {tr('Recorrência')}
                        <select value={entryForm.recurrence_rule} onChange={(e) => setEntryForm({ ...entryForm, recurrence_rule: e.target.value })}>
                          <option value="none">{tr('Único / Parcelado')}</option>
                          <option value="monthly">{tr('Mensal')}</option>
                          <option value="weekly">{tr('Semanal')}</option>
                          <option value="quarterly">{tr('Trimestral')}</option>
                          <option value="yearly">{tr('Anual')}</option>
                        </select>
                      </label>
                    </div>
                    {projectsList.length > 0 && (
                      <label>
                        {tr('Projeto / Centro de custo')}
                        <select value={entryForm.project_id} onChange={(e) => setEntryForm({ ...entryForm, project_id: e.target.value })}>
                          <option value="">{tr('Sem vínculo')}</option>
                          {projectsList.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </label>
                    )}
                    <label className="trk-check-row">
                      <input type="checkbox" checked={entryForm.is_shared} onChange={(e) => setEntryForm({ ...entryForm, is_shared: e.target.checked })} /> {tr('Despesa compartilhada (elegível a rateio)')}
                    </label>
                  </>
                )}

                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>{tr('Cancelar')}</button>
                  <button type="submit" className="btn btn-acao">{tr('Salvar lançamento')}</button>
                </div>
              </form>
            )}

            {/* Drawer de Detalhes do Lançamento */}
            {drawer === 'entry_detail' && targetEntry && (
              <div className="proposal-fields">
                <ul className="trk-cov-list">
                  <li><span>{tr('Tipo')}</span><strong>{targetEntry.entry_type === 'income' ? tr('Receita') : targetEntry.entry_type === 'expense' ? tr('Despesa') : tr('Transferência')}</strong></li>
                  <li><span>{tr('Origem')}</span><strong>{ORIGIN_LABELS[targetEntry.origin_type] || targetEntry.origin_type}</strong></li>
                  <li><span>{tr('Categoria')}</span><strong>{targetEntry.category_name ? tr(targetEntry.category_name) : targetEntry.category_name}</strong></li>
                  <li><span>{tr('Competência / Vencimento')}</span><strong className="mono">{fmtDate(targetEntry.competence_date)} · {fmtDate(targetEntry.due_date)}</strong></li>
                  <li><span>{tr('Valor total')}</span><strong className="mono">{fmtMoney(targetEntry.amountBrl)}</strong></li>
                  <li><span>{tr('Liquidado')}</span><strong className="mono">{fmtMoney(targetEntry.paidBrl)}</strong></li>
                  <li><span>{tr('Em aberto')}</span><strong className="mono">{fmtMoney(targetEntry.openBrl)}</strong></li>
                  {targetEntry.refundedBrl > 0 && <li><span>{tr('Estornado')}</span><strong className="mono">{fmtMoney(targetEntry.refundedBrl)}</strong></li>}
                </ul>
                <div className="proposal-drawer-actions">
                  {['pending', 'partial', 'overdue', 'planned'].includes(targetEntry.status) && ['income', 'expense'].includes(targetEntry.entry_type) && (
                    <button
                      type="button"
                      className="btn btn-acao"
                      onClick={() => {
                        setPayAmount(String(targetEntry.openBrl || targetEntry.amountBrl || ''));
                        setPayNote('');
                        setDrawer('pay_entry');
                      }}
                    >
                      {targetEntry.entry_type === 'income' ? tr('Registrar recebimento') : tr('Registrar pagamento')}
                    </button>
                  )}
                  {Number(targetEntry.paid_cents) > Number(targetEntry.refunded_cents) && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setPayAmount(String(((targetEntry.paid_cents - targetEntry.refunded_cents) / 100).toFixed(2)));
                        setPayNote('');
                        setDrawer('refund_entry');
                      }}
                    >
                      {tr('Estornar')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-quieto"
                    onClick={async () => {
                      await fetch(`/api/finance/v3/entries/${targetEntry.id}`, { method: 'DELETE' });
                      toast(tr('Lançamento cancelado.'));
                      setDrawer(null);
                      await loadAll(true);
                    }}
                  >
                    {tr('Cancelar título')}
                  </button>
                </div>
              </div>
            )}

            {/* Drawer de Importação CSV/XLSX/OFX */}
            {drawer === 'import' && (
              <div className="proposal-fields">
                <label className="trk-upload-box">
                  <span className="trk-upload-ico"><Upload size={18} /></span>
                  <strong>{impFile ? impFile.filename : tr('Selecionar extrato (.csv, .xlsx ou .ofx)')}</strong>
                  <span>{tr('Deduplicação automática por hash e sugestão de conciliação.')}</span>
                  <input type="file" accept=".csv,.xlsx,.ofx,.txt" disabled={impBusy} style={{ display: 'none' }} onChange={(e) => handleImportFile(e.target.files?.[0] || null)} />
                </label>

                {impPreview && (
                  <div className="trk-preview-box">
                    <p className="trk-subcopy">
                      {tr('Válidas:')} <b>{impPreview.stats.validRows}</b> · {tr('Duplicadas:')} <b>{impPreview.stats.duplicateRows}</b> · {tr('Entradas:')} <b className="mono">{fmtMoney(impPreview.stats.totalIncomeBrl)}</b> · {tr('Saídas:')} <b className="mono">{fmtMoney(impPreview.stats.totalExpenseBrl)}</b>
                    </p>
                    <div className="trk-table-wrap">
                      <table className="trk-tbl">
                        <thead><tr><th>{tr('Data')}</th><th>{tr('Descrição')}</th><th className="r">{tr('Valor')}</th><th>{tr('Status')}</th></tr></thead>
                        <tbody>
                          {(impPreview.previewRows || []).slice(0, 8).map((r: any, idx: number) => (
                            <tr key={idx}>
                              <td className="mono">{fmtDate(r.date)}</td>
                              <td>{r.title}</td>
                              <td className="r mono">{fmtMoney(r.amount)}</td>
                              <td>{r.isDuplicate ? tr('Duplicado') : r.reconciliationSuggestion?.status === 'ambiguous' ? tr('Ambíguo') : tr('Novo')}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="proposal-drawer-actions">
                      <button type="button" className="btn" onClick={() => { setImpFile(null); setImpPreview(null); }}>{tr('Limpar')}</button>
                      <button type="button" className="btn btn-acao" disabled={impBusy || !impPreview.stats.validRows || impPreview.alreadyImportedFile} onClick={commitImport}>
                        {impPreview.alreadyImportedFile ? tr('Arquivo já importado') : tr('Confirmar ({{n}})', { n: impPreview.stats.validRows })}
                      </button>
                    </div>
                  </div>
                )}

                {(ov?.imports || []).length > 0 && (
                  <div className="trk-flat-list">
                    <h4 className="fin-subhead">{tr('Histórico de importações')}</h4>
                    {(ov?.imports || []).slice(0, 6).map((imp: any) => (
                      <div key={imp.id} className="trk-flat-item">
                        <div className="trk-flat-main">
                          <strong>{imp.filename}</strong>
                          <span>{tr('{{count}} importados', { count: imp.valid_rows })} · {imp.status}</span>
                        </div>
                        {imp.status === 'committed' && (
                          <button
                            type="button"
                            className="btn"
                            onClick={async () => {
                              const r = await fetch(`/api/finance/v3/imports/${imp.id}/revert`, { method: 'POST' });
                              if (r.ok) {
                                toast(tr('Importação desfeita.'));
                                await loadAll(true);
                              }
                            }}
                          >
                            <RotateCcw size={13} /> {tr('Desfazer')}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Drawer de Transferência */}
            {drawer === 'transfer' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch('/api/finance/v3/transfers', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...transferForm, amount: Number(transferForm.amount) }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || tr('Erro ao transferir.'));
                  toast(tr('Transferência registrada.'));
                  setDrawer(null);
                  setTransferForm({ ...transferForm, amount: '', note: '' });
                  await loadAll(true);
                }}
              >
                <div className="sys-form-grid">
                  <label>{tr('Origem')}<select value={transferForm.fromAccountId} onChange={(e) => setTransferForm({ ...transferForm, fromAccountId: e.target.value })}>{accountsList.map((a: any) => <option key={a.id} value={a.id}>{a.name ? tr(a.name) : a.name}</option>)}</select></label>
                  <label>{tr('Destino')}<select value={transferForm.toAccountId} onChange={(e) => setTransferForm({ ...transferForm, toAccountId: e.target.value })}>{accountsList.map((a: any) => <option key={a.id} value={a.id}>{a.name ? tr(a.name) : a.name}</option>)}</select></label>
                </div>
                <label>{tr('Valor (R$)')}<input required type="number" min="0.01" step="0.01" className="mono" value={transferForm.amount} onChange={(e) => setTransferForm({ ...transferForm, amount: e.target.value })} /></label>
                <label>{tr('Observação')}<input value={transferForm.note} onChange={(e) => setTransferForm({ ...transferForm, note: e.target.value })} placeholder={tr('Opcional')} /></label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>{tr('Cancelar')}</button>
                  <button type="submit" className="btn btn-acao">{tr('Transferir')}</button>
                </div>
              </form>
            )}

            {/* Drawer de Novo Contrato */}
            {drawer === 'contract' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch('/api/finance/v3/contracts', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      ...contractForm,
                      readjustment_index: noBrasil ? contractForm.readjustment_index : '',
                      total: Number(contractForm.total),
                      installments: Number(contractForm.installments || 1),
                      due_day: Number(contractForm.due_day || 10),
                      contact_id: contractForm.contact_id || null,
                      supplier_id: contractForm.supplier_id || null,
                      project_id: contractForm.project_id || null,
                    }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || tr('Erro ao criar contrato.'));
                  toast(tr('Contrato criado ({{count}} parcelas).', { count: out.generatedEntries?.length || 0 }));
                  setDrawer(null);
                  setContractForm({ ...contractForm, title: '', object: '', total: '' });
                  await loadAll(true);
                }}
              >
                <div className="sys-form-grid">
                  <label>{tr('Tipo')}<select value={contractForm.kind} onChange={(e) => setContractForm({ ...contractForm, kind: e.target.value })}><option value="client">{tr('Cliente (Receita)')}</option><option value="supplier">{tr('Fornecedor (Despesa)')}</option></select></label>
                  <label>{tr('Periodicidade')}<select value={contractForm.periodicity} onChange={(e) => setContractForm({ ...contractForm, periodicity: e.target.value })}><option value="monthly">{tr('Mensal')}</option><option value="quarterly">{tr('Trimestral')}</option><option value="yearly">{tr('Anual')}</option><option value="once">{tr('Único')}</option></select></label>
                </div>
                <label>{tr('Título')}<input required value={contractForm.title} onChange={(e) => setContractForm({ ...contractForm, title: e.target.value })} placeholder={tr('Ex.: Fee Mensal · Clínica Costa')} /></label>
                <label>
                  {contractForm.kind === 'client' ? tr('Cliente') : tr('Fornecedor')}
                  {contractForm.kind === 'client' ? (
                    <BuscaCliente clientes={contacts} valor={contractForm.contact_id} rotuloVazio={tr('Nenhum (opcional)')} onChange={(id) => setContractForm({ ...contractForm, contact_id: id })} />
                  ) : (
                    <select value={contractForm.supplier_id} onChange={(e) => setContractForm({ ...contractForm, supplier_id: e.target.value })}>
                      <option value="">{tr('Selecione (opcional)')}</option>
                      {suppliers.map((sup: any) => <option key={sup.id} value={sup.id}>{sup.name}</option>)}
                    </select>
                  )}
                </label>
                <div className="sys-form-grid">
                  <label>{tr('Valor total (R$)')}<input required type="number" min="0.01" step="0.01" className="mono" value={contractForm.total} onChange={(e) => setContractForm({ ...contractForm, total: e.target.value })} /></label>
                  <label>{tr('Parcelas')}<input required type="number" min="1" max="60" className="mono" value={contractForm.installments} onChange={(e) => setContractForm({ ...contractForm, installments: e.target.value })} /></label>
                </div>
                <div className="sys-form-grid">
                  <label>{tr('Início')}<input required type="date" className="mono" value={contractForm.start_date} onChange={(e) => setContractForm({ ...contractForm, start_date: e.target.value })} /></label>
                  <label>{tr('Dia de vencimento')}<input type="number" min="1" max="28" className="mono" value={contractForm.due_day} onChange={(e) => setContractForm({ ...contractForm, due_day: e.target.value })} /></label>
                </div>
                <label className="trk-check-row"><input type="checkbox" checked={contractForm.generate_entries} onChange={(e) => setContractForm({ ...contractForm, generate_entries: e.target.checked })} /> {tr('Gerar contas a receber/pagar automaticamente')}</label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>{tr('Cancelar')}</button>
                  <button type="submit" className="btn btn-acao">{tr('Salvar contrato')}</button>
                </div>
              </form>
            )}

            {/* Drawer de Detalhes do Contrato + Timeline das Parcelas */}
            {drawer === 'contract_detail' && targetContract && (
              <div className="proposal-fields">
                <ul className="trk-cov-list">
                  <li><span>{tr('Contraparte')}</span><strong>{targetContract.counterpartyName}</strong></li>
                  <li><span>{tr('Vigência')}</span><strong className="mono">{fmtDate(targetContract.start_date)} → {fmtDate(targetContract.end_date)}</strong></li>
                  <li><span>{tr('Valor total / recorrente')}</span><strong className="mono">{fmtMoney(targetContract.totalBrl)} · {fmtMoney(targetContract.recurringBrl)}</strong></li>
                  <li><span>{tr('Liquidado / Em aberto')}</span><strong className="mono">{fmtMoney(targetContract.paidBrl)} / {fmtMoney(targetContract.openBrl)}</strong></li>
                  <li><span>{tr('Renovação automática')}</span><strong>{targetContract.auto_renew ? tr('Sim') : tr('Manual')}</strong></li>
                </ul>
                <h4 className="fin-subhead">{tr('Obrigações financeiras vinculadas')}</h4>
                <div className="trk-flat-list">
                  {(ov?.entries || []).filter((e: any) => e.contract_id === targetContract.id).map((e: any) => (
                    <div key={e.id} className="trk-flat-item">
                      <div className="trk-flat-main">
                        <strong>{e.title}</strong>
                        <span className="mono">{fmtDate(e.due_date)} · {e.status}</span>
                      </div>
                      <strong className="mono">{fmtMoney(e.amountBrl)}</strong>
                    </div>
                  ))}
                </div>
                <div className="proposal-drawer-actions">
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setDrawer(null);
                      openConsult(tr('Analise o contrato "{{titulo}}" ({{contraparte}}): valores, parcelas em aberto e renovação.', { titulo: targetContract.title, contraparte: targetContract.counterpartyName }));
                    }}
                  >
                    <Bot size={13} /> {tr('Investigar contrato')}
                  </button>
                  <button type="button" className="btn btn-quieto" onClick={() => setDrawer(null)}>{tr('Fechar')}</button>
                </div>
              </div>
            )}

            {/* Drawer de Novo Projeto */}
            {drawer === 'project' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch('/api/finance/v3/projects', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...projectForm, budget: Number(projectForm.budget || 0), contact_id: projectForm.contact_id || null }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || tr('Erro ao criar projeto.'));
                  toast(tr('Projeto criado.'));
                  setDrawer(null);
                  setProjectForm({ ...projectForm, name: '', budget: '', notes: '' });
                  await loadAll(true);
                }}
              >
                <label>{tr('Nome')}<input required value={projectForm.name} onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })} placeholder={tr('Ex.: Implantação Clínica Costa')} /></label>
                <div className="sys-form-grid">
                  <label>{tr('Tipo')}<select value={projectForm.kind} onChange={(e) => setProjectForm({ ...projectForm, kind: e.target.value })}><option value="project">{tr('Projeto')}</option><option value="cost_center">{tr('Centro de custo')}</option><option value="department">{tr('Operação')}</option></select></label>
                  <label>{tr('Rateio')}<select value={projectForm.allocation_rule} onChange={(e) => setProjectForm({ ...projectForm, allocation_rule: e.target.value })}><option value="direct">{tr('Somente diretos')}</option><option value="equal">{tr('Rateio igualitário')}</option></select></label>
                </div>
                <label>{tr('Orçamento previsto (R$)')}<input type="number" min="0" step="0.01" className="mono" value={projectForm.budget} onChange={(e) => setProjectForm({ ...projectForm, budget: e.target.value })} /></label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>{tr('Cancelar')}</button>
                  <button type="submit" className="btn btn-acao">{tr('Salvar projeto')}</button>
                </div>
              </form>
            )}

            {/* Drawer de Orçamentos */}
            {drawer === 'budget' && (
              <div className="proposal-fields">
                <form
                  className="proposal-fields"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const r = await fetch('/api/finance/v3/ai/budgets', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ ...budgetForm, limitBrl: Number(budgetForm.limitBrl) }),
                    });
                    if (r.ok) {
                      toast(tr('Orçamento salvo.'));
                      await loadAll(true);
                    }
                  }}
                >
                  <label>{tr('Nome')}<input required value={budgetForm.scope_label} onChange={(e) => setBudgetForm({ ...budgetForm, scope_label: e.target.value })} /></label>
                  <div className="sys-form-grid">
                    <label>
                      {tr('Escopo')}
                      <select value={budgetForm.scope_type} onChange={(e) => setBudgetForm({ ...budgetForm, scope_type: e.target.value })}>
                        <option value="ai">{tr('Toda IA')}</option>
                        <option value="global">{tr('Toda operação')}</option>
                        <option value="consult">{tr('Consulta')}</option>
                        <option value="agent">{tr('Agente')}</option>
                        <option value="provider">{tr('Provedor')}</option>
                        <option value="model">{tr('Modelo')}</option>
                        <option value="project">{tr('Projeto')}</option>
                      </select>
                    </label>
                    <label>{tr('Período')}<select value={budgetForm.period} onChange={(e) => setBudgetForm({ ...budgetForm, period: e.target.value })}><option value="monthly">{tr('Mensal')}</option><option value="weekly">{tr('Semanal')}</option><option value="daily">{tr('Diário')}</option></select></label>
                  </div>
                  <div className="sys-form-grid">
                    <label>{tr('Identificador (* = todos)')}<input className="mono" value={budgetForm.scope_id} onChange={(e) => setBudgetForm({ ...budgetForm, scope_id: e.target.value })} /></label>
                    <label>{tr('Teto (R$)')}<input required type="number" min="1" step="0.01" className="mono" value={budgetForm.limitBrl} onChange={(e) => setBudgetForm({ ...budgetForm, limitBrl: e.target.value })} /></label>
                  </div>
                  <label className="trk-check-row"><input type="checkbox" checked={budgetForm.enforce_block} onChange={(e) => setBudgetForm({ ...budgetForm, enforce_block: e.target.checked })} /> {tr('Bloquear novas chamadas de IA ao atingir 100%')}</label>
                  <button type="submit" className="btn btn-acao">{tr('Salvar orçamento')}</button>
                </form>

                {(ov?.budgets || []).length > 0 && (
                  <div className="trk-flat-list">
                    <h4 className="fin-subhead">{tr('Ativos')}</h4>
                    {(ov.budgets || []).map((b: any) => (
                      <div key={b.id} className="trk-flat-item">
                        <div className="trk-flat-main">
                          <strong>{b.scope_label}</strong>
                          <span className="mono">{fmtMoney(b.spentBrl)} / {fmtMoney(b.limitBrl)} ({b.pct ?? 0}%)</span>
                        </div>
                        <button
                          type="button"
                          className="trk-icon-btn danger"
                          aria-label={tr('Remover {{nome}}', { nome: b.scope_label })}
                          onClick={async () => {
                            await fetch(`/api/finance/v3/ai/budgets/${b.id}`, { method: 'DELETE' });
                            await loadAll(true);
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Drawer secundário: Tabela de Preços Versionada de IA */}
            {drawer === 'prices' && (
              <div className="proposal-fields">
                <div className="trk-panel-head">
                  <p className="trk-subcopy">{tr('Versões históricas são preservadas. Modelos locais (Ollama) usam custo de infraestrutura separado.')}</p>
                  <button type="button" className="btn btn-acao" onClick={() => setDrawer('price_add')}><Plus size={13} /> {tr('Nova tarifa')}</button>
                </div>
                <div className="trk-table-wrap">
                  <table className="trk-tbl">
                    <thead><tr><th>{tr('Modelo')}</th><th>{tr('Modo')}</th><th className="r">{tr('In / 1M')}</th><th className="r">{tr('Out / 1M')}</th><th>{tr('Versão')}</th></tr></thead>
                    <tbody>
                      {aiPrices.map((p: any) => (
                        <tr key={p.id}>
                          <td><strong>{p.provider}</strong>/<span className="mono">{p.model_pattern}</span></td>
                          <td className="trk-tbl-sub">{p.billing_mode}</td>
                          <td className="r mono">{p.input_per_1m != null ? `${p.currency} ${p.input_per_1m}` : '—'}</td>
                          <td className="r mono">{p.output_per_1m != null ? `${p.currency} ${p.output_per_1m}` : '—'}</td>
                          <td className="mono">{p.version}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {drawer === 'price_add' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch('/api/finance/v3/ai/prices', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(priceForm),
                  });
                  if (r.ok) {
                    toast(tr('Tarifa versionada salva.'));
                    setDrawer('prices');
                    await loadAll(true);
                  }
                }}
              >
                <div className="sys-form-grid">
                  <label>{tr('Provedor')}<select value={priceForm.provider} onChange={(e) => setPriceForm({ ...priceForm, provider: e.target.value })}><option value="openai">OpenAI</option><option value="anthropic">Anthropic</option><option value="gemini">Gemini</option><option value="grok">Grok</option><option value="ollama">Ollama</option></select></label>{/* i18n-ignore */}
                  <label>{tr('Modelo')}<input required className="mono" value={priceForm.model_pattern} onChange={(e) => setPriceForm({ ...priceForm, model_pattern: e.target.value })} placeholder="gpt-4o-mini" /* i18n-ignore */ /></label>
                </div>
                <div className="sys-form-grid">
                  <label>{tr('Entrada / 1M')}<input type="number" step="0.0001" className="mono" value={priceForm.input_per_1m} onChange={(e) => setPriceForm({ ...priceForm, input_per_1m: e.target.value })} /></label>
                  <label>{tr('Saída / 1M')}<input type="number" step="0.0001" className="mono" value={priceForm.output_per_1m} onChange={(e) => setPriceForm({ ...priceForm, output_per_1m: e.target.value })} /></label>
                </div>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer('prices')}>{tr('Voltar')}</button>
                  <button type="submit" className="btn btn-acao">{tr('Salvar tarifa')}</button>
                </div>
              </form>
            )}

            {/* Drawer de Inspeção da Chamada Individual de IA */}
            {drawer === 'ai_call_detail' && selectedAiCall && (
              <div className="proposal-fields">
                <ul className="trk-cov-list">
                  <li><span>{tr('Módulo / Recurso')}</span><strong>{selectedAiCall.module} · {selectedAiCall.feature}</strong></li>
                  <li><span>{tr('Provedor / Modelo')}</span><strong className="mono">{selectedAiCall.provider} / {selectedAiCall.usedModel}</strong></li>
                  <li><span>{tr('Tokens (Entrada / Saída / Cache)')}</span><strong className="mono">{selectedAiCall.inputTokens} / {selectedAiCall.outputTokens} / {selectedAiCall.cacheReadTokens}</strong></li>
                  <li><span>{tr('Latência / Retries')}</span><strong className="mono">{selectedAiCall.latencyMs} ms · {tr('{{count}} retry(s)', { count: selectedAiCall.retryCount })}</strong></li>
                  <li><span>{tr('Custo ({{status}})', { status: selectedAiCall.costStatus })}</span><strong className="mono">{selectedAiCall.costBrl != null ? fmtMoney(selectedAiCall.costBrl, 5) : tr('Indisponível')}</strong></li>
                  <li><span>{tr('Tabela / Câmbio')}</span><strong className="mono">{selectedAiCall.priceVersion} · {selectedAiCall.fxRate ?? '—'}</strong></li>
                </ul>
              </div>
            )}

            {/* Drawer de Detalhe de Rentabilidade */}
            {drawer === 'prof_detail' && selectedProfEntity && (
              <div className="proposal-fields">
                <ul className="trk-cov-list">
                  {selectedProfEntity.kind === 'client' && (
                    <>
                      <li><span>{tr('Cliente')}</span><strong>{selectedProfEntity.item.name}</strong></li>
                      <li><span>{tr('Receita / Recebido')}</span><strong className="mono">{fmtMoney(selectedProfEntity.item.revenueBrl)} / {fmtMoney(selectedProfEntity.item.receivedBrl)}</strong></li>
                      <li><span>{tr('Custos diretos + IA')}</span><strong className="mono">{fmtMoney(selectedProfEntity.item.totalCostBrl)} {tr('({{count}} chamadas IA)', { count: selectedProfEntity.item.aiCalls })}</strong></li>
                      <li><span>{tr('Margem')}</span><strong className="mono">{selectedProfEntity.item.marginPct != null ? `${selectedProfEntity.item.marginPct}%` : tr('Indisponível')}</strong></li>
                    </>
                  )}
                  {selectedProfEntity.kind === 'agent' && (
                    <>
                      <li><span>{tr('Agente')}</span><strong>{selectedProfEntity.item.agentName}</strong></li>
                      <li><span>{tr('Atendimentos / Qualificados')}</span><strong className="mono">{selectedProfEntity.item.attendances} / {selectedProfEntity.item.qualifiedLeads}</strong></li>
                      <li><span>{tr('Custo de IA / Tokens')}</span><strong className="mono">{fmtMoney(selectedProfEntity.item.costBrl, 4)} · {(selectedProfEntity.item.tokens || 0).toLocaleString('pt-BR')}</strong></li>
                      <li><span>{tr('Receita associada')}</span><strong className="mono">{fmtMoney(selectedProfEntity.item.associatedRevenueBrl)}</strong></li>
                    </>
                  )}
                  {selectedProfEntity.kind === 'campaign' && (
                    <>
                      <li><span>{tr('Campanha')}</span><strong>{selectedProfEntity.item.name}</strong></li>
                      <li><span>{tr('Mídia + IA')}</span><strong className="mono">{fmtMoney(selectedProfEntity.item.mediaSpendBrl)} + {fmtMoney(selectedProfEntity.item.aiCostBrl, 4)}</strong></li>
                      <li><span>{tr('ROAS / Margem de contribuição')}</span><strong className="mono">{selectedProfEntity.item.roas != null ? `${selectedProfEntity.item.roas}x` : '—'} · {fmtMoney(selectedProfEntity.item.contributionMarginBrl)}</strong></li>
                    </>
                  )}
                  {selectedProfEntity.kind === 'project' && (
                    <>
                      <li><span>{tr('Projeto')}</span><strong>{selectedProfEntity.item.name}</strong></li>
                      <li><span>{tr('Receita / Custos totais')}</span><strong className="mono">{fmtMoney(selectedProfEntity.item.revenueBrl)} / {fmtMoney(selectedProfEntity.item.totalCostBrl)}</strong></li>
                      <li><span>{tr('Resultado / Margem')}</span><strong className="mono">{fmtMoney(selectedProfEntity.item.profitBrl)} ({selectedProfEntity.item.marginPct != null ? `${selectedProfEntity.item.marginPct}%` : tr('Indisponível')})</strong></li>
                    </>
                  )}
                </ul>
                <div className="proposal-drawer-actions">
                  <button
                    type="button"
                    className="btn btn-acao"
                    onClick={() => {
                      const k = selectedProfEntity.kind;
                      const nm = selectedProfEntity.item.name || selectedProfEntity.item.agentName;
                      setDrawer(null);
                      openConsult(
                        k === 'agent'
                          ? tr('Investigue o consumo de IA e o retorno associado do agente {{nome}} nos últimos {{dias}} dias.', { nome: nm, dias: days })
                          : k === 'client'
                            ? tr('Analise a rentabilidade real do cliente {{nome}} cruzando receita, atendimento e custos de IA.', { nome: nm })
                            : k === 'campaign'
                              ? tr('Quanto custa adquirir e atender um cliente da campanha "{{nome}}" comparando ROAS e margem real?', { nome: nm })
                              : tr('Analise a rentabilidade do projeto "{{nome}}" e aponte oportunidades de ganho de margem.', { nome: nm })
                      );
                    }}
                  >
                    <Bot size={14} /> {tr('Investigar na Consulta')}
                  </button>
                </div>
              </div>
            )}

            {/* Drawers Pix, Fornecedor, Pagamento e Estorno */}
            {drawer === 'pix_config' && noBrasil && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await fetch('/api/settings/pix', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pixCfg) });
                  await reloadBootstrap();
                  toast(tr('Chave Pix EMVCo salva.'));
                  setDrawer(null);
                }}
              >
                <label>{tr('Chave Pix')}<input required className="mono" value={pixCfg.key} onChange={(e) => setPixCfg({ ...pixCfg, key: e.target.value })} /></label>
                <div className="sys-form-grid">
                  <label>{tr('Recebedor')}<input value={pixCfg.merchantName} onChange={(e) => setPixCfg({ ...pixCfg, merchantName: e.target.value })} /></label>
                  <label>{tr('Cidade')}<input value={pixCfg.city} onChange={(e) => setPixCfg({ ...pixCfg, city: e.target.value })} /></label>
                </div>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>{tr('Cancelar')}</button>
                  <button type="submit" className="btn btn-acao">{tr('Salvar chave')}</button>
                </div>
              </form>
            )}

            {drawer === 'pix_charge' && noBrasil && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch('/api/finance/v3/pix-charges', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...pixChargeForm, amount: Number(pixChargeForm.amount), contact_id: pixChargeForm.contact_id || null }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || tr('Erro ao gerar cobrança Pix.'));
                  setLastGeneratedPix(out.pix);
                  toast(tr('Cobrança Pix gerada como pendente.'));
                  setDrawer(null);
                  await loadAll(true);
                }}
              >
                <label>{tr('Valor (R$)')}<input required type="number" min="0.01" step="0.01" className="mono" value={pixChargeForm.amount} onChange={(e) => setPixChargeForm({ ...pixChargeForm, amount: e.target.value })} /></label>
                <label>{tr('Descrição')}<input required value={pixChargeForm.description} onChange={(e) => setPixChargeForm({ ...pixChargeForm, description: e.target.value })} /></label>
                <label>{tr('Cliente')}<BuscaCliente clientes={contacts} valor={pixChargeForm.contact_id} rotuloVazio={tr('Nenhum (opcional)')} onChange={(id) => setPixChargeForm({ ...pixChargeForm, contact_id: id })} /></label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>{tr('Cancelar')}</button>
                  <button type="submit" className="btn btn-acao">{tr('Gerar cobrança')}</button>
                </div>
              </form>
            )}

            {drawer === 'supplier' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await fetch('/api/suppliers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(supForm) });
                  setSupForm({ name: '', phone: '', category: 'Insumos' });
                  await reloadBootstrap();
                  toast(tr('Fornecedor cadastrado.'));
                  setDrawer(null);
                }}
              >
                <label>{tr('Nome')}<input required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} /></label>
                <label>WhatsApp<input required className="mono" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} /></label>
                <label>{tr('Categoria')}<input value={supForm.category} onChange={(e) => setSupForm({ ...supForm, category: e.target.value })} /></label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>{tr('Cancelar')}</button>
                  <button type="submit" className="btn btn-acao">{tr('Salvar')}</button>
                </div>
              </form>
            )}

            {drawer === 'pay_entry' && targetEntry && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch(`/api/finance/v3/entries/${targetEntry.id}/payment`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ amount: Number(payAmount), method: payMethod, note: payNote }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || tr('Erro ao liquidar.'));
                  toast(out.entry.status === 'paid' ? tr('Liquidado.') : tr('Pagamento parcial registrado.'));
                  setDrawer(null);
                  await loadAll(true);
                }}
              >
                <p className="trk-subcopy">{tr('Saldo em aberto:')} <b className="mono">{fmtMoney(targetEntry.openBrl)}</b></p>
                <div className="sys-form-grid">
                  <label>{tr('Valor (R$)')}<input required type="number" min="0.01" step="0.01" className="mono" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></label>
                  <label>{tr('Meio')}<select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>{noBrasil && <option value="pix">Pix</option>}<option value="transfer">{tr('Transferência')}</option><option value="card">{tr('Cartão')}</option><option value="boleto">{tr('Boleto')}</option><option value="cash">{tr('Dinheiro')}</option></select></label>
                </div>
                <label>{tr('Observação')}<input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder={tr('Opcional')} /></label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>{tr('Cancelar')}</button>
                  <button type="submit" className="btn btn-acao">{tr('Confirmar')}</button>
                </div>
              </form>
            )}

            {drawer === 'refund_entry' && targetEntry && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch(`/api/finance/v3/entries/${targetEntry.id}/refund`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ amount: Number(payAmount), note: payNote }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || tr('Erro ao estornar.'));
                  toast(tr('Estorno registrado.'));
                  setDrawer(null);
                  await loadAll(true);
                }}
              >
                <label>{tr('Valor do estorno (R$)')}<input required type="number" min="0.01" step="0.01" className="mono" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></label>
                <label>{tr('Motivo')}<input required value={payNote} onChange={(e) => setPayNote(e.target.value)} /></label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>{tr('Cancelar')}</button>
                  <button type="submit" className="btn btn-acao">{tr('Confirmar estorno')}</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
