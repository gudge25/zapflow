import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MaisItens, useAosPoucos } from './ui/AosPoucos';
import { comUnidade } from '../lib/rede';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  FolderOpen,
  Globe,
  LayoutGrid,
  Link2,
  List,
  MessageSquare,
  MousePointerClick,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Target,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { ChannelTag, brl, channelOf, cleanName, fmtPhone, initials } from './origin';
import { copyToClipboard } from '../lib/clipboard';
import { tr, dateLocale } from '../i18n';

type SubTab = 'visao' | 'campanhas' | 'jornadas' | 'atribuicao' | 'importacoes' | 'instalacao';
type CreateMode = 'choose' | 'connect' | 'import' | 'track' | 'manual';
type JourneyFilter = 'all' | 'with_origin' | 'without_origin' | 'with_chat' | 'with_sale';
type FunnelScope = 'base' | 'paid';

const QUICK_ORIGINS = [
  { value: 'google_ads', label: 'Google Ads', medium: 'cpc' },
  { value: 'meta_ads', label: 'Meta Ads', medium: 'cpc' },
  { value: 'instagram', label: 'Instagram', medium: 'organic' },
  { value: 'indicacao', label: tr('Indicação'), medium: 'referral' },
  { value: 'loja-fisica', label: tr('Loja Física'), medium: 'offline' },
  { value: 'site', label: tr('Site'), medium: 'organic' },
];

const MODEL_LABELS: Record<string, string> = {
  last_non_direct: tr('Última não-direta'),
  first_touch: tr('Primeira origem'),
  last_paid: tr('Última paga'),
  last_touch: tr('Última interação'),
  linear: tr('Linear'),
  time_decay: tr('Decaimento temporal'),
  assisted: tr('Assistida (60/40)'),
  manual: tr('Manual'),
};

const PROVIDER_LABELS: Record<string, string> = {
  google_ads: 'Google Ads',
  meta_ads: 'Meta Ads',
  tiktok_ads: 'TikTok Ads',
  microsoft_ads: 'Microsoft Ads',
  ga4: 'GA4',
  other_paid: tr('Mídia Paga'),
  manual: tr('Manual'),
  organic: tr('Orgânico'),
};

const SOURCE_LABELS: Record<string, string> = {
  api_sync: 'API',
  import: tr('Relatório'),
  manual: tr('Manual'),
  migrated_link: tr('Link migrado'),
  migrated_contact: tr('Contato migrado'),
};

function money(amount: number, currency: string) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: /^[A-Z]{3}$/.test(currency) ? currency : 'BRL',
  }).format(amount);
}

function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString(dateLocale(), { day: '2-digit', month: 'short' }).replace('.', '');
}

/** Passos da jornada: o servidor manda rótulos fixos em português, alguns com um valor no meio. */
const PASSO_COM_VALOR: [RegExp, string][] = [
  [/^Clique rastreado \((.*)\)$/, 'Clique rastreado ({{valor}})'],
  [/^Origem declarada \((.*)\)$/, 'Origem declarada ({{valor}})'],
  [/^Aquisição \((.*)\)$/, 'Aquisição ({{valor}})'],
  [/^Evento: (.*)$/, 'Evento: {{valor}}'],
  [/^Reunião: (.*)$/, 'Reunião: {{valor}}'],
  [/^Pedido criado: (.*)$/, 'Pedido criado: {{valor}}'],
];
function rotuloDoPasso(label: string) {
  const atendimento = /^Atendimento \((.*)\)$/.exec(label);
  if (atendimento) return tr('Atendimento ({{valor}})', { valor: atendimento[1] === 'Equipe' ? tr('Equipe') : atendimento[1] });
  for (const [re, chave] of PASSO_COM_VALOR) {
    const m = re.exec(label);
    if (m) return tr(chave, { valor: m[1] });
  }
  return tr(label);
}

function fmtDateTime(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
  const day = d.toLocaleDateString(dateLocale(), { day: '2-digit', month: 'short' }).replace('.', '');
  const time = d.toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
  return `${day} · ${time}`;
}

function fmtDelta(fromIso?: string | null, toIso?: string | null) {
  if (!fromIso || !toIso) return '';
  const a = new Date(fromIso).getTime();
  const b = new Date(toIso).getTime();
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) return '';
  const mins = Math.round((b - a) / 60000);
  if (mins < 1) return tr('<1 min');
  if (mins < 60) return tr('{{n}} min', { n: mins });
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return tr('{{n}} h', { n: hrs });
  const days = Math.round(hrs / 24);
  return tr('{{n}} d', { n: days });
}

function resolveJourneyChannel(j: any) {
  const origin = j.firstOrigin || j.lastOrigin;
  if (!origin) return 'direct';
  if (origin.channel === 'google_ads' || origin.channel === 'meta_ads') return origin.channel;
  return channelOf({
    source: origin.source || origin.channel || '',
    medium: origin.channel === 'paid' ? 'cpc' : '',
  });
}

function deriveJourneyFlow(j: any) {
  const steps: any[] = j.steps || [];
  const touchStep = steps.find((s) => s.type === 'touchpoint' || s.type === 'event');
  const chatIn = steps.find((s) => s.type === 'message_in');
  const chatOut = steps.find((s) => s.type === 'message_out');
  const chatStep = chatIn || chatOut;
  const proposalStep = steps.find((s) => s.type === 'proposal' || s.type === 'meeting');
  const paymentStep = steps.find((s) => s.type === 'payment');
  const orderStep = steps.find((s) => s.type === 'order');
  const saleStep = paymentStep || orderStep;

  const hasOrigin = Boolean(touchStep || j.firstOrigin);
  const hasClick = Boolean(touchStep && /clique/i.test(touchStep.label || ''));
  const hasChat = Boolean(chatStep);
  const hasProposal = Boolean(proposalStep || ['reuniao', 'proposta'].includes(String(j.stage || '').toLowerCase()));
  const hasSale = Boolean(saleStep || j.ordersCount > 0 || j.netRevenue > 0);
  const isPaid = Boolean(paymentStep || j.paidOrdersCount > 0 || j.receivedRevenue > 0);

  const originAt = touchStep?.at || null;
  const chatAt = chatStep?.at || null;
  const proposalAt = proposalStep?.at || null;
  const saleAt = saleStep?.at || null;

  const originTitle = hasClick ? tr('Clique') : tr('Origem');
  const originSub = hasOrigin
    ? fmtDateTime(originAt) || j.firstOrigin?.campaign || j.firstOrigin?.source || tr('registrada')
    : tr('sem origem');

  const chatSub = hasChat
    ? fmtDateTime(chatAt) || (chatOut ? tr('atendido') : tr('iniciada'))
    : tr('aguardando');

  const proposalTitle = proposalStep?.type === 'meeting' ? tr('Reunião') : tr('Proposta');
  const proposalSub = proposalStep
    ? fmtDateTime(proposalAt) || proposalStep.detail || tr('enviada')
    : hasProposal
      ? tr('etapa: {{etapa}}', { etapa: j.stage })
      : tr('aguardando');

  const saleSub = hasSale
    ? `${j.netRevenue > 0 ? brl(j.netRevenue) : tr('Pedido')} · ${isPaid ? tr('pago') : tr('pendente')}`
    : tr('aguardando');

  return {
    hasOrigin,
    hasClick,
    hasChat,
    hasProposal,
    hasSale,
    isPaid,
    originTitle,
    originSub,
    chatSub,
    proposalTitle,
    proposalSub,
    saleSub,
    gapOriginChat: fmtDelta(originAt, chatAt),
    gapChatProposal: fmtDelta(chatAt, proposalAt),
    gapProposalSale: fmtDelta(proposalAt || chatAt, saleAt),
  };
}

export function TrackingModule({
  toast,
  openChat,
  openConsult,
  openConnections,
}: {
  toast: (m: string) => void;
  openChat: (contactId: string) => void;
  openConsult?: (prompt: string) => void;
  openConnections?: () => void;
}) {
  const [sub, setSub] = useState<SubTab>('visao');
  const [model, setModel] = useState('last_non_direct');
  const [windowDays, setWindowDays] = useState(30);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState('');

  // Campaign list filters & detail view
  const [providerFilter, setProviderFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [loadError, setLoadError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [showAdvFilters, setShowAdvFilters] = useState(false);
  const [campView, setCampView] = useState<'grid' | 'table'>('grid');
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [campDetail, setCampDetail] = useState<any>(null);

  // Journeys filter & expand
  const [journeyFilter, setJourneyFilter] = useState<JourneyFilter>('all');
  const [journeySearch, setJourneySearch] = useState('');
  const [expandedJourneyId, setExpandedJourneyId] = useState<string | null>(null);

  // Funnel stage drill-down & scope + Selected origin folder
  const [funnelScope, setFunnelScope] = useState<FunnelScope>('base');
  const [funnelStageContacts, setFunnelStageContacts] = useState<{ label: string; contacts: any[]; total?: number } | null>(null);
  const [selectedFolderKey, setSelectedFolderKey] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);

  // "Nova campanha" 4-option wizard
  const [createMode, setCreateMode] = useState<CreateMode | null>(null);
  const [campForm, setCampForm] = useState({
    name: '',
    provider: 'google_ads',
    objective: 'leads',
    budget: '',
    spend: '',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: '',
    utm_source: 'google',
    utm_medium: 'cpc',
    utm_campaign: '',
  });
  const [linkForm, setLinkForm] = useState({
    name: '',
    campaign_id: '',
    source: 'google',
    medium: 'cpc',
    campaign: '',
    message: 'Olá! Vi o anúncio e quero saber mais.',
    investment: '',
  });

  // Importer state
  const [impFile, setImpFile] = useState<{ filename: string; contentBase64: string } | null>(null);
  const [impPreview, setImpPreview] = useState<any>(null);
  const [reviewedPdf, setReviewedPdf] = useState(false);
  const [mappingName, setMappingName] = useState('');
  const [impBusy, setImpBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // Attribution compare & Budget simulator & collapsed forms
  const [attrCompare, setAttrCompare] = useState<any>(null);
  const [simBudget, setSimBudget] = useState('');
  const [simResult, setSimResult] = useState<any>(null);
  const [showSimForm, setShowSimForm] = useState(false);
  const [showConvForm, setShowConvForm] = useState(false);

  // Installation forms (collapsed by default per interface guidelines)
  const [showPublicCfgForm, setShowPublicCfgForm] = useState(false);
  const [showNewSiteForm, setShowNewSiteForm] = useState(false);
  const [siteForm, setSiteForm] = useState({ name: '', domain: '' });
  const [cfgForm, setCfgForm] = useState({ publicBaseUrl: '', waNumber: '', defaultMessage: '' });
  const [testResult, setTestResult] = useState<string>('');
  const [recentEvents, setRecentEvents] = useState<any[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rV3, rLegacy, rEvts] = await Promise.all([
        fetch(`/api/tracking/v3/overview?model=${encodeURIComponent(model)}&windowDays=${windowDays}`).then((r) => r.json()),
        fetch(`/api/tracking/overview?days=${windowDays}`).then((r) => r.json()),
        fetch('/api/tracking/v3/events/recent?includeTest=1').then((r) => r.json()),
      ]);
      if (!rV3.ok) throw new Error(tr('Falha ao carregar o rastreamento.'));
      setLoadError('');
      setData({ ...rV3, legacy: rLegacy });
      setRecentEvents(rEvts.events || []);
      if (rLegacy?.config) setCfgForm(rLegacy.config);
    } catch {
      setLoadError(tr('Não foi possível carregar o rastreamento.'));
    } finally {
      setLoading(false);
    }
  }, [model, windowDays]);

  useEffect(() => {
    load();
  }, [load]);

  const loadCampaignDetail = useCallback(
    async (id: string) => {
      const r = await fetch(`/api/tracking/v3/campaigns/${id}?model=${encodeURIComponent(model)}&windowDays=${windowDays}`);
      const out = await r.json();
      if (out.ok) setCampDetail(out);
    },
    [model, windowDays]
  );

  useEffect(() => {
    if (selectedCampaignId) loadCampaignDetail(selectedCampaignId);
    else setCampDetail(null);
  }, [selectedCampaignId, loadCampaignDetail]);

  const loadAttrCompare = async () => {
    const r = await fetch(`/api/tracking/v3/attribution/compare?windowDays=${windowDays}`);
    const out = await r.json();
    if (out.ok) setAttrCompare(out.comparison);
  };

  useEffect(() => {
    if (sub === 'atribuicao') loadAttrCompare();
  }, [sub, windowDays]);

  const copyText = async (text: string, key: string) => {
    if (!(await copyToClipboard(text))) {
      toast(tr('Não foi possível copiar.'));
      return;
    }
    setCopiedKey(key);
    toast(tr('Copiado.'));
    window.setTimeout(() => setCopiedKey(''), 1600);
  };

  const askConsult = (prompt: string) => {
    if (openConsult) openConsult(prompt);
    else toast(tr('Abra a aba Consulta para investigar com IA.'));
  };

  const filteredCampaigns = useMemo(() => {
    const list = data?.campaigns || [];
    const q = search.trim().toLowerCase();
    return list.filter((c: any) => {
      if (providerFilter !== 'all' && c.provider !== providerFilter) return false;
      if (sourceFilter !== 'all' && c.data_source !== sourceFilter) return false;
      if (accountFilter !== 'all' && c.account_id !== accountFilter) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (q && !`${c.name} ${c.provider} ${c.utm_campaign} ${c.utm_source}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, providerFilter, statusFilter, sourceFilter, accountFilter, search]);

  const filteredJourneys = useMemo(() => {
    const list = data?.journeys || [];
    const q = journeySearch.trim().toLowerCase();
    return list.filter((j: any) => {
      const flow = deriveJourneyFlow(j);
      if (journeyFilter === 'with_origin' && !flow.hasOrigin) return false;
      if (journeyFilter === 'without_origin' && flow.hasOrigin) return false;
      if (journeyFilter === 'with_chat' && !flow.hasChat) return false;
      if (journeyFilter === 'with_sale' && !flow.hasSale) return false;
      if (q) {
        const hay = `${j.name || ''} ${j.phone || ''} ${j.firstOrigin?.source || ''} ${j.firstOrigin?.campaign || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, journeyFilter, journeySearch]);
  const paginaJornadas = useAosPoucos(filteredJourneys, 40, [journeyFilter, journeySearch]);

  const originFolders = useMemo(() => {
    // As pastas vêm contadas na base inteira (originSummary); "items" é só uma amostra para a lista.
    const resumo: any[] = data?.originSummary || [];
    const tones = ['lilas', 'azul', 'menta', 'sol'] as const;
    const rotulo = (raw: string, key: string) =>
      raw
        ? ({
            instagram: 'Instagram',
            google: 'Google',
            google_ads: 'Google Ads',
            meta: 'Meta Ads',
            meta_ads: 'Meta Ads',
            facebook: 'Facebook',
            'loja-fisica': tr('Loja Física'),
            indicacao: tr('Indicação'),
            site: tr('Site'),
          } as Record<string, string>)[key] || raw.replace(/[-_]+/g, ' ').replace(/\b\w/g, (m: string) => m.toUpperCase())
        : tr('Direto / Sem origem');
    return resumo
      .map((p) => ({ key: p.key as string, label: rotulo(String(p.source || ''), p.key), searchKey: String(p.source || ''), items: p.items as any[], total: Number(p.total || 0), revenue: Number(p.revenue || 0), sales: Number(p.sales || 0) }))
      .slice(0, 4)
      .map((f, idx) => ({ ...f, tone: tones[idx % tones.length] }));
  }, [data]);

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch('/api/tracking/v3/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...campForm,
        budget: Number(campForm.budget || 0),
        spend: Number(campForm.spend || 0),
        utm_campaign: campForm.utm_campaign || campForm.name,
      }),
    });
    const out = await r.json();
    if (!r.ok || !out.ok) return toast(out.error || tr('Erro ao criar campanha.'));
    toast(tr('Campanha criada.'));
    setCreateMode(null);
    setCampForm({ ...campForm, name: '', budget: '', spend: '', utm_campaign: '' });
    await load();
    setSub('campanhas');
    setSelectedCampaignId(out.campaign.id);
  };

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch('/api/tracking/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...linkForm,
        investment: Number(linkForm.investment || 0),
      }),
    });
    const out = await r.json();
    if (!r.ok) return toast(out.error || tr('Erro ao criar link.'));
    toast(tr('Link rastreável criado.'));
    setCreateMode(null);
    await load();
    if (selectedCampaignId) await loadCampaignDetail(selectedCampaignId);
  };

  const handleFilePick = async (file: File | null) => {
    if (!file || impBusy) return;
    setImpPreview(null);
    setReviewedPdf(false);
    setImpFile(null);
    if (file.size > 10 * 1024 * 1024) return toast(tr('O limite por arquivo é 10 MB.'));
    setImpBusy(true);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const contentBase64 = btoa(bin);
      setImpFile({ filename: file.name, contentBase64 });
      const r = await fetch('/api/tracking/v3/imports/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, contentBase64 }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || tr('Falha ao analisar relatório.'));
      setImpPreview(out);
    } catch (err) {
      toast(err instanceof Error ? err.message : tr('Erro ao ler arquivo.'));
    } finally {
      setImpBusy(false);
    }
  };

  const reviseMapping = async (mapping: Record<string, string>, platform = impPreview?.platform) => {
    if (!impFile || impBusy) return;
    setImpBusy(true);
    try {
      setReviewedPdf(false);
      const response = await fetch('/api/tracking/v3/imports/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...impFile, mapping, platform }),
      });
      const preview = await response.json();
      if (!response.ok) throw new Error(preview.error);
      setImpPreview(preview);
    } catch {
      toast(tr('Falha ao recalcular a prévia.'));
    } finally {
      setImpBusy(false);
    }
  };

  const commitImport = async () => {
    if (!impFile || impBusy) return;
    setImpBusy(true);
    try {
      const r = await fetch('/api/tracking/v3/imports/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: impFile.filename,
          contentBase64: impFile.contentBase64,
          platform: impPreview?.platform,
          mapping: impPreview?.mapping,
          reviewedPdf,
        }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || tr('Falha ao confirmar importação.'));
      toast(tr('Importado: {{registros}} registros em {{count}} campanha(s).', { registros: out.stats.validRows, count: out.affectedCampaigns.length }));
      setImpFile(null);
      setImpPreview(null);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : tr('Erro na importação.'));
    } finally {
      setImpBusy(false);
    }
  };

  const revertImport = async (id: string) => {
    const r = await fetch(`/api/tracking/v3/imports/${id}/revert`, { method: 'POST' });
    const out = await r.json();
    if (!r.ok || !out.ok) return toast(out.error || tr('Erro ao desfazer.'));
    toast(tr('Importação desfeita ({{count}} métricas removidas).', { count: out.deletedMetrics || 0 }));
    await load();
  };

  const runSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch('/api/tracking/v3/budget/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ totalBudget: simBudget ? Number(simBudget) : undefined, model, windowDays }),
    });
    setSimResult(await r.json());
  };

  const fireSandboxTest = async (siteKey: string) => {
    setTestResult(tr('Enviando evento isolado…'));
    const r = await fetch('/t/collect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        site_key: siteKey,
        event_name: 'page_view',
        is_test: true,
        visitor_id: 'vis_sandbox_test',
        session_id: 'ses_sandbox_test',
        utm_source: 'google',
        utm_medium: 'cpc',
        utm_campaign: 'teste_isolado_sdk',
        page_url: window.location.origin + '/teste-sdk',
      }),
    });
    const out = await r.json();
    if (out.ok) {
      setTestResult(tr('Evento de teste recebido ({{id}}). Métricas de produção preservadas.', { id: out.eventId }));
      await load();
    } else {
      setTestResult(tr('Erro no teste: {{erro}}', { erro: out.error || tr('falha') }));
    }
  };

  const assignContactOrigin = async (contactId: string, source: string, medium: string) => {
    if (!source) return;
    setAssigningId(contactId);
    try {
      const r = await fetch(`/api/tracking/v3/contacts/${contactId}/origin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source, medium }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || tr('Erro ao salvar origem.'));
      toast(tr('Origem registrada no contato.'));
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : tr('Falha ao salvar origem.'));
    } finally {
      setAssigningId(null);
    }
  };

  const basePublic = (cfgForm.publicBaseUrl || window.location.origin).replace(/\/+$/, '');
  const summary = data?.summary || {
    spend: null,
    paidLeads: 0,
    sales: 0,
    attributedRevenue: 0,
    receivedRevenue: 0,
    unattributedRevenue: 0,
    cpa: null,
    cpl: null,
    roas: null,
  };
  const health = data?.health;
  const platformLayer: any[] = data?.funnel?.platformLayer || [];
  const observedLayer: any[] = data?.funnel?.observedLayer || [];
  const baseLayer: any[] = data?.funnel?.baseLayer || [];
  const activeFunnelLayer = funnelScope === 'base' && baseLayer.length > 0 ? baseLayer : observedLayer;
  const maxObserved = Math.max(1, ...activeFunnelLayer.filter((s) => !s.isCurrency).map((s) => Number(s.count || 0)));
  const selectedFolder = originFolders.find((f) => f.key === selectedFolderKey) || null;

  if (loadError) {
    return (
      <section className="trk-panel" role="alert">
        <div className="trk-empty">
          <strong>{loadError}</strong>
          <button type="button" className="btn btn-acao" onClick={load}>
            {tr('Tentar novamente')}
          </button>
        </div>
      </section>
    );
  }

  // ============================================================================
  // DETALHE DE UMA CAMPANHA (com Links, Dimensões, Funil, Vazamentos e Consulta)
  // ============================================================================
  if (selectedCampaignId && campDetail?.campaign) {
    const camp = campDetail.campaign;
    const dims = campDetail.dimensions || [];
    const links = camp.links || [];
    return (
      <div className="miolo trk">
        <div className="cli360-header">
          <div className="cli360-header-top">
            <button type="button" className="cli360-back-btn" onClick={() => setSelectedCampaignId(null)}>
              <ArrowLeft size={15} /> {tr('Voltar para Campanhas')}
            </button>
            <div className="cli360-status-controls">
              <span className="selo">{PROVIDER_LABELS[camp.provider] || camp.provider}</span>
              <span className="selo">{camp.status === 'active' ? tr('Ativa') : camp.status}</span>
              <span className="selo">{SOURCE_LABELS[camp.data_source] || camp.data_source}</span>
            </div>
          </div>
          <div className="cli360-header-main">
            <div className="cli360-title">
              <h2>{camp.name}</h2>
              <p className="mono">
                utm_source={camp.utm_source || '—'} · utm_medium={camp.utm_medium || '—'} · utm_campaign={camp.utm_campaign || '—'} {/* i18n-ignore */}
              </p>
            </div>
            <div className="cli360-actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setLinkForm({
                    name: `Link · ${camp.name}`,
                    campaign_id: camp.id,
                    source: camp.utm_source || 'google',
                    medium: camp.utm_medium || 'cpc',
                    campaign: camp.utm_campaign || camp.name,
                    message: 'Olá! Vi o anúncio e quero saber mais.',
                    investment: '',
                  });
                  setCreateMode('track');
                }}
              >
                <Link2 size={14} /> {tr('Novo link nesta campanha')}
              </button>
              <button
                type="button"
                className="btn btn-acao"
                onClick={() =>
                  askConsult(
                    tr('Investigue a campanha {{id}} ("{{nome}}") no modelo {{modelo}} ({{dias}} dias): avalie investimento, leads, vendas, vazamentos e o que otimizar.', { id: camp.id, nome: camp.name, modelo: model, dias: windowDays })
                  )
                }
              >
                <Bot size={14} /> {tr('Investigar na Consulta')}
              </button>
            </div>
          </div>
        </div>

        <div className="bento-grid-4">
          <div className="bento-card trk-kpi">
            <div className="bento-title">{tr('Investimento')}</div>
            <div className="bento-big mono">{money(camp.financial.spend, camp.currency)}</div>
            <div className="bento-sub">
              {tr('Orçamento: {{orcamento}} · CPC: {{cpc}}', { orcamento: money(camp.financial.budget, camp.currency), cpc: camp.financial.cpc != null ? money(camp.financial.cpc, camp.currency) : '—' })}
            </div>
          </div>
          <div className="bento-card trk-kpi">
            <div className="bento-title">{tr('Leads & CPL')}</div>
            <div className="bento-big mono">{camp.observedMetrics.leads}</div>
            <div className="bento-sub">
              {tr('Qualificados: {{qualificados}} · CPL: {{cpl}}', { qualificados: camp.observedMetrics.qualifiedLeads, cpl: camp.financial.cpl != null ? money(camp.financial.cpl, camp.currency) : '—' })}
            </div>
          </div>
          <div className="bento-card trk-kpi">
            <div className="bento-title">{tr('Vendas & CPA')}</div>
            <div className="bento-big mono">{camp.observedMetrics.sales}</div>
            <div className="bento-sub">
              {tr('CPA: {{cpa}} · Conv.: {{conv}}', { cpa: camp.financial.cac != null ? money(camp.financial.cac, camp.currency) : '—', conv: camp.financial.conversionRate != null ? `${camp.financial.conversionRate}%` : '—' })}
            </div>
          </div>
          <div className="bento-card trk-kpi trk-kpi-ink">
            <div className="bento-title">{tr('Receita líquida')}</div>
            <div className="bento-big mono">{brl(camp.observedMetrics.netRevenue)}</div>
            <div className="trk-roas">
              <span>ROAS</span> {/* i18n-ignore */}
              <strong className="mono">{camp.financial.roas != null ? `${camp.financial.roas}x` : '—'}</strong>
            </div>
          </div>
        </div>

        <div className="cli360-split-2">
          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>{tr('Links rastreáveis da campanha ({{n}})', { n: links.length })}</h3>
                <p>{tr('Gerenciados diretamente aqui, preservando URLs e cliques históricos.')}</p>
              </div>
            </div>
            {links.length === 0 ? (
              <p className="cli-d-muted">{tr('Esta campanha roda sem link ZapFlow (rastreio por UTM, importação ou API).')}</p>
            ) : (
              <div className="trk-flat-list">
                {links.map((l: any) => {
                  const url = comUnidade(`${basePublic}/r/${l.slug}`);
                  return (
                    <div key={l.id} className="trk-flat-item">
                      <div className="trk-flat-main">
                        <strong>{l.name}</strong>
                        <span className="mono">{url}</span>
                      </div>
                      <button type="button" className="btn" onClick={() => copyText(url, l.id)}>
                        {copiedKey === l.id ? <Check size={13} /> : <Copy size={13} />} {tr('Copiar')}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>{tr('Anúncios, Palavras-chave & Termos ({{n}})', { n: dims.length })}</h3>
                <p>{tr('Dimensões importadas ou sincronizadas da plataforma.')}</p>
              </div>
            </div>
            {dims.length === 0 ? (
              <p className="cli-d-muted">{tr('Nenhuma dimensão detalhada importada ainda. Importe um CSV/XLSX de anúncios ou palavras-chave.')}</p>
            ) : (
              <div className="trk-flat-list">
                {dims.slice(0, 12).map((d: any) => (
                  <div key={d.id} className="trk-flat-item">
                    <div className="trk-flat-main">
                      <strong>{d.name}</strong>
                      <span>
                        {tr('{{tipo}} · {{cliques}} cliques · {{conv}} conv. plataforma', { tipo: d.dim_type, cliques: d.clicks, conv: d.conversions })}
                      </span>
                    </div>
                    <b className="mono">{money(d.spend, camp.currency)}</b>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <details className="trk-panel trk-disclosure">
          <summary>{tr('Desempenho diário · últimos {{dias}} dias', { dias: windowDays })}</summary>
          {campDetail.daily?.length ? (
            <div className="trk-table-wrap">
              <table className="trk-tbl">
                <thead>
                  <tr>
                    <th>{tr('Data')}</th>
                    <th className="r">{tr('Gasto')}</th>
                    <th className="r">{tr('Cliques')}</th>
                    <th className="r">{tr('Conversões da plataforma')}</th>
                  </tr>
                </thead>
                <tbody>
                  {campDetail.daily.map((r: any) => (
                    <tr key={r.metric_date + r.currency}>
                      <td>{fmtDate(r.metric_date + 'T12:00:00')}</td>
                      <td className="r mono">{money(r.spend, r.currency)}</td>
                      <td className="r mono">{r.clicks}</td>
                      <td className="r mono">{r.conversions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="cli-d-muted">{tr('Sem métricas diárias no período selecionado.')}</p>
          )}
        </details>

        {campDetail.changes?.map((c: any) => (
          <p className="trk-note" key={c.metric}>
            {tr('{{metrica}} variou {{pct}}% entre as duas últimas semanas completas de dados.', {
              metrica: ({ spend: tr('Gasto'), cpc: tr('Custo por clique'), conversionRate: tr('Conversão da plataforma') } as Record<string, string>)[c.metric] || c.metric,
              pct: c.changePct,
            })}
          </p>
        ))}

        {campDetail.leakages?.length > 0 && (
          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>{tr('Vazamentos comerciais nesta campanha')}</h3>
                <p>{tr('Pontos de perda detectados após o clique pago.')}</p>
              </div>
            </div>
            <div className="trk-flat-list">
              {campDetail.leakages.map((lk: any) => (
                <div key={lk.id} className="trk-flat-leak">
                  <div className="trk-leak-head">
                    <strong>
                      <AlertTriangle size={14} /> {lk.title}
                    </strong>
                  </div>
                  <p>
                    {lk.evidence} — {lk.recommendation}
                  </p>
                  <div className="trk-leak-contacts">
                    {(lk.contacts || []).slice(0, 6).map((ct: any) => (
                      <button key={ct.id} type="button" className="cli-chip" onClick={() => openChat(ct.id)}>
                        <MessageSquare size={12} /> {cleanName(ct.name)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {createMode && renderCreateDrawer()}
      </div>
    );
  }

  function renderCreateDrawer() {
    if (!createMode) return null;
    return (
      <div className="proposal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setCreateMode(null)}>
        <div className="proposal-drawer">
          <div className="proposal-drawer-head">
            <div>
              <p className="proposal-kicker">{tr('RASTREAMENTO')}</p>
              <h3>
                {createMode === 'choose'
                  ? tr('Nova campanha')
                  : createMode === 'manual'
                    ? tr('Cadastro manual de campanha')
                    : createMode === 'track'
                      ? tr('Rastrear campanha existente')
                      : tr('Conectar plataforma de anúncios')}
              </h3>
            </div>
            <button type="button" aria-label={tr('Fechar')} onClick={() => setCreateMode(null)}>
              <X size={20} />
            </button>
          </div>

          {createMode === 'choose' && (
            <div className="trk-wizard-grid">
              <button type="button" className="trk-wizard-opt" onClick={() => setCreateMode('connect')}>
                <Globe size={18} />
                <div>
                  <strong>{tr('Conectar plataforma')}</strong>
                  <span>{tr('Consulte contas disponíveis para sincronização e configure o acesso.')}</span>
                </div>
              </button>
              <button
                type="button"
                className="trk-wizard-opt"
                onClick={() => {
                  setCreateMode(null);
                  setSub('importacoes');
                }}
              >
                <FileSpreadsheet size={18} />
                <div>
                  <strong>{tr('Importar relatório (CSV / XLSX / PDF)')}</strong>
                  <span>{tr('Suba qualquer exportação de anúncios com detecção automática de colunas.')}</span>
                </div>
              </button>
              <button type="button" className="trk-wizard-opt" onClick={() => setCreateMode('track')}>
                <Link2 size={18} />
                <div>
                  <strong>{tr('Rastrear campanha existente')}</strong>
                  <span>{tr('Crie um link rastreável ou parâmetros UTM para uma campanha já ativa.')}</span>
                </div>
              </button>
              <button type="button" className="trk-wizard-opt" onClick={() => setCreateMode('manual')}>
                <Target size={18} />
                <div>
                  <strong>{tr('Cadastro manual')}</strong>
                  <span>{tr('Cadastre campanha, plataforma, orçamento, gasto e período sem APIs externas.')}</span>
                </div>
              </button>
            </div>
          )}

          {createMode === 'connect' && (
            <div className="proposal-fields">
              <p className="trk-subcopy">{tr('As credenciais ficam protegidas com criptografia local na central de Conexões.')}</p>
              <div className="trk-flat-list">
                {(data?.adapters || []).map((a: any) => (
                  <div key={a.provider} className="trk-flat-item">
                    <div className="trk-flat-main">
                      <strong>{tr(a.name)}</strong>
                      <span>{a.configured ? tr('Status: {{status}}', { status: a.status }) : tr('Faltam credenciais ({{n}})', { n: a.missingFields.length })}</span>
                    </div>
                    <div className="trk-inline-actions">
                      {a.configured && a.capabilities.importCampaigns ? (
                        <button
                          type="button"
                          className="btn"
                          onClick={async () => {
                            const r = await fetch(`/api/tracking/v3/adapters/${a.provider}/sync`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: '{}',
                            });
                            const out = await r.json();
                            toast(out.ok ? tr('Sincronizado ({{count}} campanhas).', { count: out.campaignsSynced || 0 }) : out.error || tr('Falha ao sincronizar.'));
                            await load();
                          }}
                        >
                          <RefreshCw size={13} /> {tr('Sincronizar')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => {
                            setCreateMode(null);
                            openConnections?.();
                          }}
                        >
                          {tr('Configurar')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setCreateMode('choose')}>
                  {tr('Voltar')}
                </button>
                {openConnections && (
                  <button
                    type="button"
                    className="btn btn-acao"
                    onClick={() => {
                      setCreateMode(null);
                      openConnections();
                    }}
                  >
                    {tr('Abrir Central de Conexões')}
                  </button>
                )}
              </div>
            </div>
          )}

          {createMode === 'manual' && (
            <form onSubmit={handleCreateCampaign} className="proposal-fields">
              <label>
                {tr('Nome da campanha')}
                <input
                  required
                  value={campForm.name}
                  onChange={(e) => setCampForm({ ...campForm, name: e.target.value })}
                  placeholder={tr('Ex.: Pesquisa Google · Harmonização SP')}
                />
              </label>
              <div className="sys-form-grid">
                <label>
                  {tr('Plataforma')}
                  <select
                    value={campForm.provider}
                    onChange={(e) => setCampForm({ ...campForm, provider: e.target.value, utm_source: e.target.value.replace('_ads', '') })}
                  >
                    <option value="google_ads">Google Ads</option> {/* i18n-ignore */}
                    <option value="meta_ads">Meta Ads</option> {/* i18n-ignore */}
                    <option value="tiktok_ads">TikTok Ads</option> {/* i18n-ignore */}
                    <option value="microsoft_ads">Microsoft Ads</option> {/* i18n-ignore */}
                    <option value="other_paid">{tr('Outra mídia paga')}</option>
                  </select>
                </label>
                <label>
                  {tr('Objetivo')}
                  <select value={campForm.objective} onChange={(e) => setCampForm({ ...campForm, objective: e.target.value })}>
                    <option value="leads">{tr('Geração de leads')}</option>
                    <option value="sales">{tr('Vendas diretas')}</option>
                    <option value="whatsapp">{tr('Conversas WhatsApp')}</option>
                    <option value="branding">{tr('Alcance / Branding')}</option>
                  </select>
                </label>
              </div>
              <div className="sys-form-grid">
                <label>
                  {tr('Orçamento planejado (R$)')}
                  <input type="number" min="0" step="0.01" className="mono" value={campForm.budget} onChange={(e) => setCampForm({ ...campForm, budget: e.target.value })} />
                </label>
                <label>
                  {tr('Investimento realizado (R$)')}
                  <input type="number" min="0" step="0.01" className="mono" value={campForm.spend} onChange={(e) => setCampForm({ ...campForm, spend: e.target.value })} />
                </label>
              </div>
              <div className="sys-form-grid">
                <label>
                  utm_source {/* i18n-ignore */}
                  <input className="mono" value={campForm.utm_source} onChange={(e) => setCampForm({ ...campForm, utm_source: e.target.value })} />
                </label>
                <label>
                  utm_campaign {/* i18n-ignore */}
                  <input
                    className="mono"
                    value={campForm.utm_campaign}
                    onChange={(e) => setCampForm({ ...campForm, utm_campaign: e.target.value })}
                    placeholder={tr('Automático pelo nome')}
                  />
                </label>
              </div>
              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setCreateMode('choose')}>
                  {tr('Voltar')}
                </button>
                <button type="submit" className="btn btn-acao">
                  {tr('Criar campanha')}
                </button>
              </div>
            </form>
          )}

          {createMode === 'track' && (
            <form onSubmit={handleCreateLink} className="proposal-fields">
              <label>
                {tr('Nome do link rastreável')}
                <input
                  required
                  value={linkForm.name}
                  onChange={(e) => setLinkForm({ ...linkForm, name: e.target.value })}
                  placeholder={tr('Ex.: Botão WhatsApp · Anúncio 01')}
                />
              </label>
              <label>
                {tr('Vincular à campanha (opcional)')}
                <select value={linkForm.campaign_id} onChange={(e) => setLinkForm({ ...linkForm, campaign_id: e.target.value })}>
                  <option value="">{tr('Criar/identificar por UTM')}</option>
                  {(data?.campaigns || []).map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({PROVIDER_LABELS[c.provider] || c.provider})
                    </option>
                  ))}
                </select>
              </label>
              <div className="sys-form-grid">
                <label>
                  utm_source {/* i18n-ignore */}
                  <input className="mono" value={linkForm.source} onChange={(e) => setLinkForm({ ...linkForm, source: e.target.value })} />
                </label>
                <label>
                  utm_medium {/* i18n-ignore */}
                  <input className="mono" value={linkForm.medium} onChange={(e) => setLinkForm({ ...linkForm, medium: e.target.value })} />
                </label>
              </div>
              <label>
                utm_campaign {/* i18n-ignore */}
                <input className="mono" value={linkForm.campaign} onChange={(e) => setLinkForm({ ...linkForm, campaign: e.target.value })} />
              </label>
              <label>
                {tr('Mensagem inicial no WhatsApp')}
                <input value={linkForm.message} onChange={(e) => setLinkForm({ ...linkForm, message: e.target.value })} />
              </label>
              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setCreateMode('choose')}>
                  {tr('Voltar')}
                </button>
                <button type="submit" className="btn btn-acao">
                  {tr('Gerar link rastreável')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  const coveragePct = health ? Math.round(Number(health.originCoveragePct || 0)) : 0;
  const activeAdvFiltersCount = [sourceFilter !== 'all', accountFilter !== 'all', statusFilter !== 'all'].filter(Boolean).length;

  // Primeira carga: esqueleto em vez de zeros (com base grande os números levam um instante).
  if (loading && !data) {
    return (
      <div className="miolo trk" aria-busy="true">
        <div className="bento-grid-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bento-card fin-skeleton" />
          ))}
        </div>
        <div className="fin-skeleton fin-skeleton-lg" />
      </div>
    );
  }

  return (
    <div className="miolo trk">
      {/* Toolbar limpa inspirada na referência: sub-abas em pílulas + período 7d/30d/90d + CTA */}
      <div className="trk-toolbar">
        <div className="segmentado" role="tablist" aria-label={tr('Seções de Rastreamento')}>
          {(
            [
              ['visao', tr('Visão geral')],
              ['campanhas', tr('Campanhas ({{n}})', { n: (data?.campaigns || []).length })],
              ['jornadas', tr('Jornadas')],
              ['atribuicao', tr('Atribuição')],
              ['importacoes', tr('Importações')],
              ['instalacao', tr('Instalação')],
            ] as [SubTab, string][]
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={sub === id} className={sub === id ? 'active' : ''} onClick={() => setSub(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="trk-toolbar-right">
          <label className="trk-model-pill" aria-label={tr('Modelo de atribuição')}>
            <SlidersHorizontal size={13} />
            <select aria-label={tr('Modelo de atribuição')} value={model} onChange={(e) => setModel(e.target.value)}>
              {Object.entries(MODEL_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>

          <div className="trk-period" role="group" aria-label={tr('Janela de atribuição')}>
            {[7, 30, 90].map((d) => (
              <button key={d} type="button" className={windowDays === d ? 'on' : ''} onClick={() => setWindowDays(d)}>
                {tr('{{n}}d', { n: d })}
              </button>
            ))}
          </div>

          <button type="button" className="btn btn-acao" onClick={() => setCreateMode('choose')}>
            <Plus size={15} /> {tr('Nova campanha')}
          </button>
        </div>
      </div>

      {/* === ABA 1: VISÃO GERAL === */}
      {sub === 'visao' && (
        <>
          <div className="bento-grid-4">
            <div className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">{tr('Investimento realizado')}</div>
                  <div className="bento-sub">{summary.spend != null ? tr('Mídia paga · últimos {{n}}d', { n: windowDays }) : tr('Sem gasto importado')}</div>
                </div>
                <span className="trk-kpi-ico">
                  <Wallet size={16} />
                </span>
              </div>
              <div className="bento-big mono">{summary.spend != null ? brl(summary.spend) : '—'}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">{summary.spend != null ? tr('CPL médio') : tr('Importar CSV/XLSX/PDF')}</span>
                {summary.spend != null ? (
                  <span className="bento-meta-v mono">{summary.cpl != null ? brl(summary.cpl) : '—'}</span>
                ) : (
                  <button type="button" className="trk-inline-link" onClick={() => setSub('importacoes')}>
                    {tr('Importar →')}
                  </button>
                )}
              </div>
            </div>

            <div className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">{tr('Leads pagos')}</div>
                  <div className="bento-sub">{tr('Atribuídos a campanhas')}</div>
                </div>
                <span className="trk-kpi-ico">
                  <Target size={16} />
                </span>
              </div>
              <div className="bento-big mono">{summary.paidLeads}</div>
              <div className="trk-ratio">
                <div className="bento-meta-row">
                  <span className="bento-meta-k">{tr('Cobertura da base')}</span>
                  <span className="bento-meta-v mono">{health ? `${health.originCoveragePct}%` : '—'}</span>
                </div>
                <div className="trk-ratio-bar">
                  <span style={{ width: `${Math.min(100, Math.max(0, coveragePct))}%` }} />
                </div>
              </div>
            </div>

            <div className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">{tr('Vendas & CPA')}</div>
                  <div className="bento-sub">{MODEL_LABELS[model]}</div>
                </div>
                <span className="trk-kpi-ico">
                  <BarChart3 size={16} />
                </span>
              </div>
              <div className="bento-big mono">{summary.sales}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">{tr('Custo por venda')}</span>
                <span className="bento-meta-v mono">{summary.cpa != null ? brl(summary.cpa) : '—'}</span>
              </div>
            </div>

            <div className="bento-card trk-kpi trk-kpi-ink">
              <div className="bento-head">
                <div>
                  <div className="bento-title">{tr('Receita atribuída')}</div>
                  <div className="bento-sub">
                    {summary.unattributedRevenue > 0
                      ? tr('Sem campanha: {{valor}}', { valor: brl(summary.unattributedRevenue) })
                      : tr('Recebida: {{valor}}', { valor: brl(summary.receivedRevenue) })}
                  </div>
                </div>
                <span className="trk-kpi-ico">
                  <Sparkles size={16} />
                </span>
              </div>
              <div className="bento-big mono">{brl(summary.attributedRevenue)}</div>
              <div className="trk-roas">
                <span>{tr('ROAS (receita / gasto)')}</span>
                <strong className="mono">{summary.roas != null ? `${summary.roas}x` : '—'}</strong>
              </div>
            </div>
          </div>

          {/* Pastas de Origens (Folder Cards clicáveis com painel acionável de contatos e classificação) */}
          {originFolders.length > 0 && (
            <section className="trk-folders-block" aria-label={tr('Canais e origens de aquisição')}>
              <div className="trk-section-bar">
                <div className="trk-section-title">
                  <h3>{tr('Origens da Base')}</h3>
                  <span className="trk-count-pill mono">{originFolders.length}</span>
                  <span className="trk-section-hint">{tr('Clique em uma pasta para abrir contatos, atribuir origens ou criar link')}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-quieto"
                  onClick={() => {
                    setJourneySearch('');
                    setJourneyFilter('all');
                    setSub('jornadas');
                  }}
                >
                  {tr('Ver todas as jornadas')} <ArrowRight size={13} />
                </button>
              </div>

              <div className="trk-folders-grid">
                {originFolders.map((folder) => {
                  const previewLeads = folder.items.slice(0, 4);
                  const extra = Math.max(0, folder.total - previewLeads.length);
                  const isSelected = selectedFolderKey === folder.key;
                  return (
                    <button
                      key={folder.key}
                      type="button"
                      aria-expanded={isSelected}
                      className={`trk-folder tone-${folder.tone} ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => setSelectedFolderKey(isSelected ? null : folder.key)}
                    >
                      <div className="trk-folder-top-edge" aria-hidden="true">
                        <span className="trk-folder-tab" />
                        <span className="trk-folder-sheet" />
                      </div>
                      <div className="trk-folder-body">
                        <div className="trk-folder-top">
                          <span className={`trk-squircle tone-${folder.tone}`}>
                            <FolderOpen size={15} />
                          </span>
                          <span className="trk-folder-arrow" aria-hidden="true">
                            {isSelected ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </span>
                        </div>
                        <div className="trk-folder-mid">
                          <strong>{folder.label}</strong>
                          <span className="mono">
                            {folder.revenue > 0 ? tr('{{receita}} · {{count, number}} pedido(s)', { receita: brl(folder.revenue), count: folder.sales }) : tr('{{count, number}} lead(s) na base', { count: folder.total })}
                          </span>
                        </div>
                        <div className="trk-folder-foot">
                          <div className="trk-avatar-stack">
                            {previewLeads.map((ld: any) => (
                              <span key={ld.contactId} className="trk-mini-av" title={cleanName(ld.name)}>
                                {initials(ld.name)}
                              </span>
                            ))}
                            {extra > 0 && <span className="trk-mini-av is-more mono" title={tr('mais {{n, number}}', { n: extra })}>+{new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(extra)}</span>}
                          </div>
                          <span className="trk-folder-count mono">
                            {tr('{{count, number}} contatos', { count: folder.total })}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Painel acionável aberto ao clicar em qualquer Folder Card */}
              {selectedFolder && (
                <div className="trk-panel trk-folder-drawer">
                  <div className="trk-panel-head">
                    <div>
                      <h3>
                        {tr('Pasta: {{nome}} ({{n, number}})', { nome: selectedFolder.label, n: selectedFolder.total })}
                      </h3>
                      <p>
                        {selectedFolder.key === '__direct__'
                          ? tr('Classifique a origem real destes contatos para aumentar a cobertura da base e atribuir vendas.')
                          : tr('{{contatos, number}} contato(s) · {{pedidos, number}} pedido(s) · Receita acumulada: {{receita}}.', { contatos: selectedFolder.total, pedidos: selectedFolder.sales, receita: brl(selectedFolder.revenue) })}
                      </p>
                    </div>
                    <div className="trk-inline-actions">
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          setJourneyFilter(selectedFolder.key === '__direct__' ? 'without_origin' : 'with_origin');
                          setJourneySearch(selectedFolder.key === '__direct__' ? '' : selectedFolder.searchKey);
                          setSub('jornadas');
                        }}
                      >
                        {tr('Ver no fluxograma')} <ArrowRight size={13} />
                      </button>
                      {selectedFolder.key !== '__direct__' && (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => {
                            setLinkForm({
                              ...linkForm,
                              name: `Link · ${selectedFolder.label}`,
                              source: selectedFolder.searchKey || 'manual',
                              medium: 'organic',
                              campaign: selectedFolder.searchKey || '',
                            });
                            setCreateMode('track');
                          }}
                        >
                          <Link2 size={13} /> {tr('Criar link desta origem')}
                        </button>
                      )}
                      <button type="button" className="btn btn-quieto" aria-label={tr('Fechar pasta')} onClick={() => setSelectedFolderKey(null)}>
                        <X size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="trk-flat-list">
                    {selectedFolder.items.slice(0, 12).map((ld: any) => (
                      <div key={ld.contactId} className="trk-flat-item">
                        <div className="trk-jr-who">
                          <span className="trk-avatar">{initials(ld.name)}</span>
                          <div>
                            <strong>{cleanName(ld.name)}</strong>
                            <span>
                              <span className="selo">{ld.stage || tr('lead')}</span>
                              {ld.phone && <em className="mono">{fmtPhone(ld.phone)}</em>}
                              {ld.netRevenue > 0 && <b className="mono">{brl(ld.netRevenue)}</b>}
                            </span>
                          </div>
                        </div>

                        <div className="trk-inline-actions">
                          {selectedFolder.key === '__direct__' && (
                            <select
                              aria-label={tr('Atribuir origem para {{nome}}', { nome: cleanName(ld.name) })}
                              className="trk-assign-select"
                              defaultValue=""
                              disabled={assigningId === ld.contactId}
                              onChange={(e) => {
                                const opt = QUICK_ORIGINS.find((o) => o.value === e.target.value);
                                if (opt) assignContactOrigin(ld.contactId, opt.value, opt.medium);
                              }}
                            >
                              <option value="" disabled>
                                {assigningId === ld.contactId ? tr('Salvando…') : tr('Atribuir origem…')}
                              </option>
                              {QUICK_ORIGINS.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          )}
                          <button type="button" className="btn" onClick={() => openChat(ld.contactId)}>
                            <MessageSquare size={13} /> {tr('Conversa')}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Funil Investigável com alternador real: Toda a base do CRM vs Mídia Paga */}
          <section className="trk-panel">
            <div className="trk-panel-head trk-jr-toolbar">
              <div>
                <h3>{tr('Funil Investigável')}</h3>
                <p>
                  {funnelScope === 'base'
                    ? tr('Etapas reais de toda a base do CRM. Clique em qualquer etapa com contatos para inspecionar e abrir conversa.')
                    : tr('Métricas agregadas da plataforma separadas das etapas atribuídas a campanhas pagas.')}
                </p>
              </div>
              <div className="trk-inline-actions">
                <div className="trk-period" role="group" aria-label={tr('Escopo do funil')}>
                  <button
                    type="button"
                    className={funnelScope === 'base' ? 'on' : ''}
                    onClick={() => {
                      setFunnelScope('base');
                      setFunnelStageContacts(null);
                    }}
                  >
                    {tr('Toda a base ({{n}})', { n: health?.totalContacts ?? 0 })}
                  </button>
                  <button
                    type="button"
                    className={funnelScope === 'paid' ? 'on' : ''}
                    onClick={() => {
                      setFunnelScope('paid');
                      setFunnelStageContacts(null);
                    }}
                  >
                    {tr('Mídia paga ({{n}})', { n: summary.paidLeads })}
                  </button>
                </div>
                <button
                  type="button"
                  className="btn"
                  onClick={() => askConsult(tr('Estou perdendo dinheiro no tráfego ou no atendimento? Analise meu funil completo, vazamentos e campanhas.'))}
                >
                  <Bot size={14} /> {tr('Diagnosticar na Consulta')}
                </button>
              </div>
            </div>

            <div className="trk-funnel-rails">
              {funnelScope === 'paid' && platformLayer.length > 0 && (
                <div className="trk-funnel-band">
                  <div className="trk-funnel-band-label">{tr('Plataforma (agregado)')}</div>
                  <div className="trk-funnel-rail is-platform">
                    {platformLayer.map((st: any, idx: number) => (
                      <React.Fragment key={st.id}>
                        <div className="trk-stage-node is-static">
                          <span className="trk-stage-label">{tr(st.label.replace(/\s*\(Plataforma\)/i, ''))}</span>
                          <strong className="mono">{st.isCurrency ? brl(st.count) : st.count}</strong>
                          <span className="trk-stage-rate mono">{st.rateFromPrev != null ? tr('{{pct}}% conv.', { pct: st.rateFromPrev }) : tr('topo')}</span>
                        </div>
                        {idx < platformLayer.length - 1 && (
                          <span className="trk-stage-arrow" aria-hidden="true">
                            <ChevronRight size={14} />
                          </span>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}

              <div className="trk-funnel-band">
                <div className="trk-funnel-band-label">
                  {funnelScope === 'base' ? tr('Operação real (toda a base CRM)') : tr('Operação real (atribuído a mídia paga)')}
                </div>
                <div className="trk-funnel-rail is-crm">
                  {activeFunnelLayer.map((st: any, idx: number) => {
                    const countNum = Number(st.count || 0);
                    const hasContacts = Boolean(st.clickable && (st.contacts?.length || st.contactIds?.length));
                    const fillPct = st.isCurrency
                      ? countNum > 0
                        ? 100
                        : 0
                      : countNum > 0
                        ? Math.max(8, Math.round((countNum / maxObserved) * 100))
                        : 0;
                    const isActive = funnelStageContacts?.label === st.label;
                    return (
                      <React.Fragment key={st.id}>
                        <button
                          type="button"
                          disabled={!hasContacts}
                          className={`trk-stage-node ${hasContacts ? 'clickable' : ''} ${isActive ? 'active' : ''}`}
                          onClick={() => hasContacts && setFunnelStageContacts(isActive ? null : { label: st.label, contacts: st.contacts || [], total: Number(st.count) || (st.contacts || []).length })}
                        >
                          <span className="trk-stage-bar" aria-hidden="true">
                            <i style={{ width: `${fillPct}%` }} />
                          </span>
                          <span className="trk-stage-label">{tr(st.label)}</span>
                          <strong className="mono">{st.isCurrency ? brl(countNum) : countNum}</strong>
                          <span className="trk-stage-rate mono">
                            {st.rateFromPrev != null ? `${st.rateFromPrev}%` : hasContacts ? tr('ver contatos') : '—'}
                          </span>
                        </button>
                        {idx < activeFunnelLayer.length - 1 && (
                          <span className="trk-stage-arrow" aria-hidden="true">
                            <ChevronRight size={13} />
                          </span>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            </div>

            {funnelStageContacts && (
              <div className="trk-drill-box">
                <div className="trk-panel-head">
                  <div>
                    <h3>
                      {tr(funnelStageContacts.label)} ({(funnelStageContacts.total ?? funnelStageContacts.contacts.length).toLocaleString('pt-BR')})
                    </h3>
                  </div>
                  <button type="button" className="btn btn-quieto" onClick={() => setFunnelStageContacts(null)}>
                    <X size={13} /> {tr('Fechar')}
                  </button>
                </div>
                <div className="trk-flat-list">
                  {funnelStageContacts.contacts.slice(0, 15).map((ct: any) => (
                    <div key={ct.id} className="trk-flat-item">
                      <div className="trk-jr-who">
                        <span className="trk-avatar">{initials(ct.name)}</span>
                        <div>
                          <strong>{cleanName(ct.name)}</strong>
                          <span>
                            <span className="selo">{ct.stage || tr('lead')}</span>
                            <em className="mono">{ct.originSource || tr('Sem origem')}</em>
                            {ct.phone && <em className="mono">{fmtPhone(ct.phone)}</em>}
                            {ct.netRevenue > 0 && <b className="mono">{brl(ct.netRevenue)}</b>}
                          </span>
                        </div>
                      </div>
                      <button type="button" className="btn" onClick={() => openChat(ct.id)}>
                        <MessageSquare size={13} /> {tr('Conversa')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Linha inferior equilibrada: Vazamentos + Saúde com anel de cobertura */}
          <div className="trk-row trk-row-b">
            <section className="trk-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>{tr('Vazamentos comerciais ({{n}})', { n: (data?.leakages || []).length })}</h3>
                  <p>{tr('Perdas detectadas após a aquisição paga com evidências reais do CRM.')}</p>
                </div>
              </div>
              {!(data?.leakages || []).length ? (
                <div className="trk-clean-ok">
                  <CheckCircle2 size={18} />
                  <div>
                    <strong>{tr('Nenhum vazamento crítico detectado')}</strong>
                    <p>{tr('Quando campanhas tiverem gasto sem retorno ou leads sem resposta, o alerta aparece aqui.')}</p>
                  </div>
                </div>
              ) : (
                <div className="trk-flat-list">
                  {(data?.leakages || []).slice(0, 6).map((lk: any) => (
                    <div key={lk.id} className="trk-flat-leak">
                      <div className="trk-leak-head">
                        <strong>
                          <AlertTriangle size={14} /> {lk.title}
                        </strong>
                        <button
                          type="button"
                          className="btn btn-quieto"
                          onClick={() => askConsult(tr('Investigue o vazamento "{{titulo}}" na campanha {{campanha}} e proponha plano de recuperação.', { titulo: lk.title, campanha: lk.campaignId }))}
                        >
                          <Bot size={13} /> {tr('Investigar')}
                        </button>
                      </div>
                      <p>{lk.evidence}</p>
                      <div className="trk-leak-contacts">
                        {(lk.contacts || []).slice(0, 4).map((ct: any) => (
                          <button key={ct.id} type="button" className="cli-chip" onClick={() => openChat(ct.id)}>
                            <MessageSquare size={12} /> {cleanName(ct.name)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="trk-panel trk-coverage">
              <div className="trk-panel-head">
                <div>
                  <h3>{tr('Saúde & Cobertura')}</h3>
                  <p>{tr('Qualidade dos eventos e origens na base.')}</p>
                </div>
                <button type="button" className="btn btn-quieto" onClick={() => setSub('instalacao')}>
                  {tr('Diagnóstico')} <ArrowRight size={13} />
                </button>
              </div>
              {health && (
                <div className="trk-cov-body">
                  <div className="trk-cov-ring" style={{ ['--p' as string]: coveragePct }} aria-label={tr('Cobertura {{pct}}%', { pct: coveragePct })}>
                    <span className="mono">{coveragePct}%</span>
                  </div>
                  <ul className="trk-cov-list">
                    <li>
                      <span>{tr('Script SDK')}</span>
                      <strong className={health.scriptDetected ? 'is-ok' : 'is-muted'}>
                        {health.scriptDetected ? tr('Ativo') : tr('Aguardando')}
                      </strong>
                    </li>
                    <li>
                      <span>{tr('Contatos com origem')}</span>
                      <strong className="mono">
                        {health.totalContacts - health.contactsWithoutOrigin}/{health.totalContacts}
                      </strong>
                    </li>
                    <li>
                      <span>{tr('Vendas sem atribuição')}</span>
                      <strong className="mono">{health.unattributedOrders}</strong>
                    </li>
                    <li>
                      <span>{tr('Coletor HTTPS')}</span>
                      <strong className={health.publicHttpsConfigured ? 'is-ok' : 'is-muted'}>
                        {health.publicHttpsConfigured ? tr('Pronto') : tr('Local')}
                      </strong>
                    </li>
                    <li>
                      <span>{tr('Fila de reconciliação')}</span>
                      <strong className="mono">{health.openReconciliations}</strong>
                    </li>
                  </ul>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* === ABA 2: CAMPANHAS INDEPENDENTES === */}
      {sub === 'campanhas' && (
        <section className="trk-panel">
          <div className="cli-filters">
            <div className="cli-chips">
              {['all', 'google_ads', 'meta_ads', 'tiktok_ads', 'microsoft_ads', 'organic'].map((p) => (
                <button key={p} type="button" className={`cli-chip ${providerFilter === p ? 'on' : ''}`} onClick={() => setProviderFilter(p)}>
                  {p === 'all' ? tr('Todas') : PROVIDER_LABELS[p] || p}
                </button>
              ))}
            </div>
            <div className="cli-filters-right">
              <label className="cli-search">
                <Search size={14} />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr('Buscar campanha…')} />
              </label>
              <div className="trk-view-toggle" role="group" aria-label={tr('Modo de visualização')}>
                <button type="button" className={campView === 'grid' ? 'on' : ''} onClick={() => setCampView('grid')} title={tr('Visualização em cards')} aria-label={tr('Visualização em cards')}>
                  <LayoutGrid size={14} />
                </button>
                <button type="button" className={campView === 'table' ? 'on' : ''} onClick={() => setCampView('table')} title={tr('Visualização em tabela')} aria-label={tr('Visualização em tabela')}>
                  <List size={14} />
                </button>
              </div>
              <button
                type="button"
                className={`btn ${showAdvFilters || activeAdvFiltersCount > 0 ? 'trk-btn-active' : ''}`}
                onClick={() => setShowAdvFilters((v) => !v)}
              >
                <Filter size={13} /> {tr('Filtros')}{activeAdvFiltersCount > 0 ? ` (${activeAdvFiltersCount})` : ''}
              </button>
            </div>
          </div>

          {showAdvFilters && (
            <div className="trk-adv-filters">
              <label>
                {tr('Origem dos dados')}
                <select aria-label={tr('Origem dos dados')} value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
                  <option value="all">{tr('Todas as origens')}</option>
                  {Array.from(new Set<string>((data?.campaigns || []).map((c: any) => c.data_source))).map((v) => (
                    <option key={v} value={v}>
                      {SOURCE_LABELS[v] || v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {tr('Conta de anúncios')}
                <select aria-label={tr('Conta de anúncios')} value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)}>
                  <option value="all">{tr('Todas as contas')}</option>
                  {(data?.accounts || []).map((a: any) => (
                    <option key={a.id} value={a.id}>
                      {a.name} {a.external_account_id}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {tr('Status')}
                <select aria-label={tr('Status da campanha')} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="all">{tr('Todos status')}</option>
                  <option value="active">{tr('Ativas')}</option>
                  <option value="paused">{tr('Pausadas')}</option>
                </select>
              </label>
            </div>
          )}

          {filteredCampaigns.length === 0 ? (
            <div className="trk-empty">
              <strong>{tr('Nenhuma campanha encontrada')}</strong>
              <p>{tr('Comece importando um relatório CSV/XLSX/PDF, cadastrando manualmente ou conectando sua conta de anúncios.')}</p>
              <div className="trk-empty-actions">
                <button type="button" className="btn btn-acao" onClick={() => setSub('importacoes')}>
                  <FileSpreadsheet size={14} /> {tr('Importar relatório')}
                </button>
                <button type="button" className="btn" onClick={() => setCreateMode('manual')}>
                  <Target size={14} /> {tr('Cadastro manual')}
                </button>
                <button type="button" className="btn" onClick={() => setCreateMode('connect')}>
                  <Globe size={14} /> {tr('Conectar conta')}
                </button>
              </div>
            </div>
          ) : campView === 'grid' ? (
            <div className="trk-camp-grid">
              {filteredCampaigns.map((c: any) => {
                const tone =
                  c.provider === 'google_ads'
                    ? 'azul'
                    : c.provider === 'meta_ads'
                      ? 'lilas'
                      : c.provider === 'organic'
                        ? 'menta'
                        : 'sol';
                return (
                  <article key={c.id} className="trk-camp-card" onClick={() => setSelectedCampaignId(c.id)}>
                    <div className="trk-camp-card-top">
                      <span className={`trk-squircle trk-squircle-lg tone-${tone}`}>
                        <Target size={18} />
                      </span>
                      <div className="trk-camp-card-head">
                        <div className="trk-camp-meta mono">
                          {tr('{{plataforma}} · {{count}} link(s) · {{origem}}', { plataforma: PROVIDER_LABELS[c.provider] || c.provider, count: c.linksCount, origem: SOURCE_LABELS[c.data_source] || c.data_source })}
                        </div>
                        <h4>{c.name}</h4>
                      </div>
                      <span className={`trk-status-dot ${c.status === 'active' ? 'is-active' : ''}`} title={c.status === 'active' ? tr('Ativa') : c.status} />
                    </div>

                    <div className="trk-camp-card-foot">
                      <div className="trk-camp-metric-col">
                        <span className="trk-micro-label">{tr('Funil (L · Q · V)')}</span>
                        <div className="trk-mini-stepper" aria-label={tr('Leads, qualificados e vendas')}>
                          <span className="trk-mini-node is-menta mono">{c.observedMetrics.leads}</span>
                          <i />
                          <span className="trk-mini-node is-azul mono">{c.observedMetrics.qualifiedLeads || 0}</span>
                          <i />
                          <span className="trk-mini-node is-ink mono">{c.observedMetrics.sales}</span>
                        </div>
                      </div>

                      <div className="trk-camp-metric-col">
                        <span className="trk-micro-label">{tr('Investido')}</span>
                        <strong className="mono">{money(c.financial.spend, c.currency)}</strong>
                      </div>

                      <div className="trk-camp-metric-col is-right">
                        <span className="trk-micro-label">{tr('Receita · ROAS')}</span>
                        <strong className="mono">
                          {brl(c.observedMetrics.netRevenue)} {c.financial.roas != null ? `(${c.financial.roas}x)` : ''}
                        </strong>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="trk-table-wrap">
              <table className="trk-tbl">
                <thead>
                  <tr>
                    <th>{tr('Campanha')}</th>
                    <th>{tr('Plataforma')}</th>
                    <th className="r">{tr('Investimento')}</th>
                    <th className="r">{tr('Leads')}</th>
                    <th className="r">{tr('Vendas')}</th>
                    <th className="r">{tr('Receita Líq.')}</th>
                    <th className="r">ROAS</th> {/* i18n-ignore */}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filteredCampaigns.map((c: any) => (
                    <tr key={c.id} className="trk-tbl-row" onClick={() => setSelectedCampaignId(c.id)}>
                      <td>
                        <strong>{c.name}</strong>
                        <div className="trk-tbl-sub">
                          {tr('{{count}} link(s) · {{origem}}', { count: c.linksCount, origem: SOURCE_LABELS[c.data_source] || c.data_source })}
                        </div>
                      </td>
                      <td>
                        <span className="selo">{PROVIDER_LABELS[c.provider] || c.provider}</span>
                      </td>
                      <td className="r mono">{money(c.financial.spend, c.currency)}</td>
                      <td className="r mono">{c.observedMetrics.leads}</td>
                      <td className="r mono">{c.observedMetrics.sales}</td>
                      <td className="r mono">
                        <strong>{brl(c.observedMetrics.netRevenue)}</strong>
                      </td>
                      <td className="r mono">{c.financial.roas != null ? `${c.financial.roas}x` : '—'}</td>
                      <td className="r" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="btn btn-quieto"
                          onClick={() => askConsult(tr('Investigue a campanha {{id}} ("{{nome}}"): compare investimento, leads, vendas e desperdícios.', { id: c.id, nome: c.name }))}
                        >
                          <Bot size={13} /> {tr('Consultar')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* === ABA 3: JORNADAS COM FLUXOGRAMA VISUAL LEAD POR LEAD + TRILHA COMPLETA EXPANSÍVEL === */}
      {sub === 'jornadas' && (
        <section className="trk-panel">
          <div className="trk-panel-head trk-jr-toolbar">
            <div>
              <h3>{tr('Jornadas')}</h3>
              <p>{tr('Do clique no anúncio até a venda, lead por lead. Clique em um lead para abrir a linha do tempo completa.')}</p>
            </div>
            <div className="trk-jr-controls">
              <div className="cli-chips">
                {(
                  [
                    ['all', tr('Todos ({{n}})', { n: (data?.journeys || []).length })],
                    ['with_origin', tr('Com origem')],
                    ['without_origin', tr('Sem origem')],
                    ['with_chat', tr('Em conversa')],
                    ['with_sale', tr('Com venda')],
                  ] as [JourneyFilter, string][]
                ).map(([id, label]) => (
                  <button key={id} type="button" className={`cli-chip ${journeyFilter === id ? 'on' : ''}`} onClick={() => setJourneyFilter(id)}>
                    {label}
                  </button>
                ))}
              </div>
              <label className="cli-search">
                <Search size={14} />
                <input value={journeySearch} onChange={(e) => setJourneySearch(e.target.value)} placeholder={tr('Buscar lead ou origem…')} />
              </label>
            </div>
          </div>

          {filteredJourneys.length === 0 ? (
            <div className="trk-empty">
              <strong>{tr('Nenhuma jornada encontrada')}</strong>
              <p>{tr('Ajuste o filtro ou aguarde novos cliques, eventos do SDK ou conversas no WhatsApp.')}</p>
            </div>
          ) : (
            <div className="trk-journeys">
              {paginaJornadas.itens.map((j: any) => {
                const flow = deriveJourneyFlow(j);
                const ch = resolveJourneyChannel(j);
                const isExpanded = expandedJourneyId === j.contactId;
                return (
                  <article key={j.contactId} className={`trk-jr-item ${isExpanded ? 'is-open' : ''}`}>
                    <div className="trk-jr">
                      <button
                        type="button"
                        className="trk-jr-trigger"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedJourneyId(isExpanded ? null : j.contactId)}
                      >
                        {/* Coluna 1: Identidade + Origem */}
                        <div className="trk-jr-who">
                          <span className="trk-avatar">{initials(j.name)}</span>
                          <div>
                            <strong>{cleanName(j.name)}</strong>
                            <span>
                              <ChannelTag channel={ch} />
                              {j.phone && <em className="mono">{fmtPhone(j.phone)}</em>}
                              {j.touchpointsCount > 1 && <span className="trk-ref mono">{tr('{{count}} toques', { count: j.touchpointsCount })}</span>}
                            </span>
                          </div>
                        </div>

                        {/* Coluna 2: Fluxograma Horizontal Conectado (Clique/Origem -> Conversa -> Proposta -> Venda) */}
                        <ol className="trk-steps trk-flow" aria-label={tr('Fluxograma da jornada de {{nome}}', { nome: cleanName(j.name) })}>
                          <li className={flow.hasOrigin ? 'done' : ''}>
                            <span className="trk-step-dot">
                              {flow.hasClick ? <MousePointerClick size={13} /> : <Globe size={13} />}
                            </span>
                            <div>
                              <strong>{flow.originTitle}</strong>
                              <span className="mono">{flow.originSub}</span>
                            </div>
                          </li>

                          <li className={`trk-step-gap ${flow.hasOrigin && flow.hasChat ? 'reached' : ''}`} aria-hidden="true">
                            {flow.gapOriginChat && <span>{flow.gapOriginChat}</span>}
                          </li>

                          <li className={flow.hasChat ? 'done' : ''}>
                            <span className="trk-step-dot">
                              <MessageSquare size={13} />
                            </span>
                            <div>
                              <strong>{tr('Conversa')}</strong>
                              <span className="mono">{flow.chatSub}</span>
                            </div>
                          </li>

                          <li className={`trk-step-gap ${flow.hasChat && flow.hasProposal ? 'reached' : ''}`} aria-hidden="true">
                            {flow.gapChatProposal && <span>{flow.gapChatProposal}</span>}
                          </li>

                          <li className={flow.hasProposal ? 'done' : ''}>
                            <span className="trk-step-dot">
                              {flow.proposalTitle === tr('Reunião') ? <Calendar size={13} /> : <FileText size={13} />}
                            </span>
                            <div>
                              <strong>{flow.proposalTitle}</strong>
                              <span className="mono">{flow.proposalSub}</span>
                            </div>
                          </li>

                          <li className={`trk-step-gap ${flow.hasSale ? 'reached' : ''}`} aria-hidden="true">
                            {flow.gapProposalSale && <span>{flow.gapProposalSale}</span>}
                          </li>

                          <li className={`${flow.hasSale ? 'done' : ''} ${flow.isPaid ? 'win' : ''}`}>
                            <span className="trk-step-dot">
                              <CheckCircle2 size={13} />
                            </span>
                            <div>
                              <strong>{tr('Venda')}</strong>
                              <span className="mono">{flow.saleSub}</span>
                            </div>
                          </li>
                        </ol>
                      </button>

                      {/* Coluna 3: Ações discretas */}
                      <div className="trk-jr-side">
                        <button
                          type="button"
                          className="trk-icon-btn"
                          aria-label={isExpanded ? tr('Recolher detalhes da jornada') : tr('Ver trilha completa da jornada')}
                          title={isExpanded ? tr('Recolher detalhes') : tr('Ver trilha completa')}
                          onClick={() => setExpandedJourneyId(isExpanded ? null : j.contactId)}
                        >
                          {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        </button>
                        <button
                          type="button"
                          className="trk-icon-btn"
                          aria-label={tr('Abrir conversa de {{nome}}', { nome: cleanName(j.name) })}
                          title={tr('Abrir conversa')}
                          onClick={() => openChat(j.contactId)}
                        >
                          <MessageSquare size={15} />
                        </button>
                      </div>
                    </div>

                    {/* Detalhamento expansível com todos os eventos reais do Rastreamento 3.0 */}
                    {isExpanded && (
                      <div className="trk-jr-detail">
                        <div className="trk-jr-detail-meta">
                          <span>
                            {tr('1ª origem:')} <b>{j.firstOrigin ? `${j.firstOrigin.source || j.firstOrigin.channel}${j.firstOrigin.campaign ? ` · ${j.firstOrigin.campaign}` : ''}` : tr('Sem origem registrada')}</b>
                          </span>
                          {j.lastOrigin && j.touchpointsCount > 1 && (
                            <span>
                              {tr('Última origem:')} <b>{j.lastOrigin.source || j.lastOrigin.channel}</b>
                            </span>
                          )}
                          <span>
                            {tr('Etapa atual:')} <b>{j.stage || tr('lead')}</b>
                          </span>
                          <button
                            type="button"
                            className="btn btn-quieto"
                            onClick={() => askConsult(tr('Analise a jornada completa do contato {{nome}} ({{id}}): origem, atendimento, pedidos e próximo passo.', { nome: cleanName(j.name), id: j.contactId }))}
                          >
                            <Bot size={13} /> {tr('Investigar na Consulta')}
                          </button>
                        </div>

                        <ol className="trk-jr-events">
                          {(j.steps || []).map((st: any, idx: number) => (
                            <li key={idx} className={`trk-jr-evt type-${st.type}`}>
                              <span className="trk-jr-evt-dot" aria-hidden="true" />
                              <div className="trk-jr-evt-body">
                                <div className="trk-jr-evt-top">
                                  <strong>{rotuloDoPasso(st.label)}</strong>
                                  <span className="mono">{fmtDateTime(st.at)}</span>
                                </div>
                                {st.detail && <p>{st.detail}</p>}
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </article>
                );
              })}
              <MaisItens resta={paginaJornadas.resta} total={paginaJornadas.total} passo={paginaJornadas.passo} onMais={paginaJornadas.mais} />
            </div>
          )}
        </section>
      )}

      {/* === ABA 4: ATRIBUIÇÃO, COORTES, DIVERGÊNCIAS, SIMULADOR & FEEDBACK LOOP === */}
      {sub === 'atribuicao' && (
        <>
          <div className="cli360-split-2">
            <section className="trk-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>{tr('Comparador de Modelos')}</h3>
                  <p>{tr('Recalcula sobre o mesmo histórico sem somar mais de 100% por venda.')}</p>
                </div>
                <button type="button" className="btn btn-quieto" onClick={loadAttrCompare}>
                  <RefreshCw size={13} /> {tr('Atualizar')}
                </button>
              </div>
              {attrCompare ? (
                <div className="trk-attr-compare">
                  {Object.entries(attrCompare).map(([mKey, mVal]: [string, any]) => {
                    const attributed = (mVal.totals?.netRevenue || 0) - (mVal.totals?.unattributedRevenue || 0);
                    const unattributed = mVal.totals?.unattributedRevenue || 0;
                    const total = attributed + unattributed;
                    const share = total > 0 ? Math.round((attributed / total) * 100) : 0;
                    return (
                      <div key={mKey} className={`trk-attr-row ${model === mKey ? 'is-current' : ''}`}>
                        <div className="trk-attr-top">
                          <strong>{MODEL_LABELS[mKey] || mKey}</strong>
                          <span className="mono">{brl(attributed)}</span>
                        </div>
                        <div className="trk-ratio-bar">
                          <span style={{ width: `${share}%` }} />
                        </div>
                        <div className="trk-tbl-sub">
                          {tr('Atribuído:')} <b className="mono">{brl(attributed)}</b> · {tr('Sem origem:')} <span className="mono">{brl(unattributed)}</span>
                        </div>
                        {(mVal.byCampaign || []).length > 0 && (
                          <ul>
                            {(mVal.byCampaign || []).slice(0, 3).map((c: any, idx: number) => (
                              <li key={idx}>
                                <span>{c.name}</span>
                                <b className="mono">{brl(c.netRevenue)}</b>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="cli-d-muted">{tr('Carregando comparação…')}</p>
              )}
            </section>

            <section className="trk-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>{tr('Simulador de Orçamento')}</h3>
                  <p>{tr('Projeção conservadora baseada apenas no ROAS observado no período.')}</p>
                </div>
                <button type="button" className="btn" onClick={() => setShowSimForm((v) => !v)}>
                  {showSimForm ? tr('Fechar') : tr('Simular verba')}
                </button>
              </div>
              {showSimForm && (
                <form className="cli360-task-form" onSubmit={runSimulation}>
                  <input
                    className="input mono"
                    type="number"
                    min="0"
                    step="100"
                    value={simBudget}
                    onChange={(e) => setSimBudget(e.target.value)}
                    placeholder={tr('Orçamento total em R$ (atual: {{atual}})', { atual: summary.spend ?? 0 })}
                  />
                  <button type="submit" className="btn btn-acao">
                    {tr('Calcular')}
                  </button>
                </form>
              )}
              {simResult ? (
                <div className="trk-flat-list">
                  <p className="trk-tbl-sub">{simResult.disclaimer}</p>
                  {(simResult.allocations || []).map((a: any) => (
                    <div key={a.campaignId} className="trk-flat-item">
                      <div className="trk-flat-main">
                        <strong>{a.campaignName}</strong>
                        <span>{a.rationale}</span>
                      </div>
                      <div className="trk-right-col">
                        <b className="mono">
                          {brl(a.currentSpend)} → {brl(a.suggestedSpend)}
                        </b>
                        <span className="trk-tbl-sub mono">
                          {a.delta >= 0 ? '+' : ''}
                          {brl(a.delta)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="cli-d-muted">{tr('Clique em “Simular verba” para testar redistribuição entre campanhas com histórico real.')}</p>
              )}
            </section>
          </div>

          <div className="cli360-split-2">
            <section className="trk-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>{tr('Coortes por Mês')}</h3>
                  <p>{tr('Maturação, recorrência e LTV observado por safra de entrada.')}</p>
                </div>
              </div>
              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr>
                      <th>{tr('Safra')}</th>
                      <th className="r">{tr('Leads')}</th>
                      <th className="r">{tr('Compradores')}</th>
                      <th className="r">{tr('Recorrência')}</th>
                      <th className="r">{tr('LTV Obs.')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.cohorts || []).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="cli-d-muted">
                          {tr('Sem safras suficientes no período.')}
                        </td>
                      </tr>
                    ) : (
                      (data?.cohorts || []).map((c: any) => (
                        <tr key={c.cohortMonth}>
                          <td className="mono">
                            <strong>{c.cohortMonth}</strong>
                          </td>
                          <td className="r mono">{c.leads}</td>
                          <td className="r mono">
                            {c.buyers} ({c.conversionPct}%)
                          </td>
                          <td className="r mono">{c.repeatPct}%</td>
                          <td className="r mono">
                            <strong>{brl(c.observedLtv)}</strong>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="trk-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>{tr('Divergências & Retorno de Conversões')}</h3>
                  <p>{tr('Comparativo plataforma × CRM e envio de conversões offline ao Google Ads.')}</p>
                </div>
                <div className="trk-inline-actions">
                  <button type="button" className="btn" onClick={() => setShowConvForm((v) => !v)}>
                    {showConvForm ? tr('Fechar') : tr('Preparar envio')}
                  </button>
                  <a className="btn" href="/api/tracking/google-ads-offline.csv">
                    <Download size={13} /> CSV
                  </a>
                </div>
              </div>

              {showConvForm && (
                <form
                  className="proposal-fields trk-inline-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const fields = new FormData(e.currentTarget);
                    const response = await fetch('/api/tracking/v3/conversions/enqueue', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ ...Object.fromEntries(fields), consentGranted: fields.has('consent') }),
                    });
                    const out = await response.json();
                    toast(out.ok ? tr('Conversão na fila para revisão.') : out.error || out.reason);
                    if (out.ok) setShowConvForm(false);
                    await load();
                  }}
                >
                  <label>
                    {tr('Pedido com clique do Google')}
                    <select required name="orderId">
                      <option value="">{tr('Selecione um pedido')}</option>
                      {(data?.eligibleOrders || []).map((o: any) => (
                        <option key={o.id} value={o.id}>
                          {o.customer_name} · {o.item_name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="sys-form-grid">
                    <label>
                      {tr('Conta de destino')}
                      <select required name="accountId">
                        <option value="csv">{tr('Somente exportar CSV')}</option>
                        {(data?.accounts || [])
                          .filter((a: any) => a.provider === 'google_ads' && a.status === 'connected')
                          .map((a: any) => (
                            <option key={a.id} value={a.id}>
                              {a.external_account_id}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      {tr('Evento')}
                      <select name="eventName">
                        <option value="sale_confirmed">{tr('Venda confirmada')}</option>
                        <option value="payment_confirmed">{tr('Pagamento recebido')}</option>
                      </select>
                    </label>
                  </div>
                  <label className="trk-check-row">
                    <input type="checkbox" name="consent" required /> {tr('O cliente autorizou compartilhar esta conversão com o Google Ads.')}
                  </label>
                  <div>
                    <button type="submit" className="btn btn-acao">
                      {tr('Colocar na fila de revisão')}
                    </button>
                  </div>
                </form>
              )}

              {(data?.discrepancies || []).length === 0 ? (
                <p className="cli-d-muted">{tr('Sem divergências registradas entre relatórios da plataforma e vendas do CRM.')}</p>
              ) : (
                <div className="trk-flat-list">
                  {(data?.discrepancies || []).map((d: any) => (
                    <div key={d.campaignId} className="trk-flat-leak">
                      <strong>{d.campaignName}</strong>
                      <p>
                        {tr('Plataforma:')} <b>{d.platformReportedConversions}</b> {tr('conv.')}{' · CRM: '}<b>{d.crmObservedLeads}</b> {tr('leads')} / <b>{d.crmAttributedSales}</b> {tr('vendas')}.
                        {d.explanations?.[0] ? ` ${d.explanations[0]}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {(data?.conversionQueue || []).length > 0 && (
                <div className="trk-flat-list">
                  {(data?.conversionQueue || []).map((row: any) => (
                    <div className="trk-flat-item" key={row.id}>
                      <div className="trk-flat-main">
                        <strong>
                          {row.event_name} · {brl(row.value)}
                        </strong>
                        <span>
                          {row.status} · {row.last_error || fmtDate(row.event_time)}
                        </span>
                      </div>
                      {row.provider === 'google_ads' && row.account_id && ['pending', 'failed'].includes(row.status) && (
                        <button
                          type="button"
                          className="btn"
                          onClick={async () => {
                            if (!window.confirm(tr('Enviar esta conversão de {{valor}} à conta Google Ads vinculada?', { valor: brl(row.value) }))) return;
                            const response = await fetch(`/api/tracking/v3/conversions/${row.id}/transmit`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ confirmed: true }),
                            });
                            const out = await response.json();
                            toast(out.ok ? tr('Recebimento confirmado pelo Google Ads.') : out.error);
                            await load();
                          }}
                        >
                          {tr('Enviar ao Google Ads')}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="trk-tbl-sub">
                {tr('Fila de retorno de conversões:')} <b className="mono">{(data?.conversionQueue || []).length}</b> {tr('evento(s) registrado(s).')}
              </div>
            </section>
          </div>
        </>
      )}

      {/* === ABA 5: IMPORTADOR INTELIGENTE UNIVERSAL (CSV / XLSX / PDF) === */}
      {sub === 'importacoes' && (
        <>
          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>{tr('Importar Relatório de Mídia')}</h3>
                <p>{tr('Detecção automática de plataforma, moeda, colunas PT/EN, totais e sobreposição de períodos — com prévia e desfazer.')}</p>
              </div>
              <div className="trk-format-chips" aria-hidden="true">
                <span className="trk-ref mono">CSV</span>
                <span className="trk-ref mono">XLSX</span> {/* i18n-ignore */}
                <span className="trk-ref mono">PDF</span>
              </div>
            </div>

            <label
              className={`trk-upload-box ${dragActive ? 'is-drag' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const f = e.dataTransfer.files?.[0] || null;
                if (f) handleFilePick(f);
              }}
            >
              <span className="trk-upload-ico">
                <Upload size={18} />
              </span>
              <strong>{impFile ? impFile.filename : tr('Arraste o relatório aqui ou clique para selecionar')}</strong>
              <span>{tr('Google Ads, Meta Ads, TikTok Ads, Microsoft Ads, GA4 ou planilha customizada (máx. 10 MB).')}</span>
              <input
                disabled={impBusy}
                type="file"
                accept=".csv,.xlsx,.pdf,.txt"
                style={{ display: 'none' }}
                onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
              />
            </label>

            {impPreview && (
              <div className="trk-preview-box">
                <div className="trk-panel-head">
                  <div>
                    <h3>{tr('Prévia: {{arquivo}}', { arquivo: impPreview.filename })}</h3>
                    <p>
                      {tr('Plataforma:')} <b>{PROVIDER_LABELS[impPreview.platform] || impPreview.platform}</b> · {tr('Granularidade:')} <b>{impPreview.granularity}</b> · {tr('Período:')}{' '}
                      <b>{impPreview.periodStart ? tr('{{inicio}} a {{fim}}', { inicio: impPreview.periodStart, fim: impPreview.periodEnd }) : tr('Não informado')}</b> · {tr('Moeda:')} <b>{impPreview.currency}</b>
                    </p>
                  </div>
                  <div className="trk-inline-actions">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setImpFile(null);
                        setImpPreview(null);
                      }}
                    >
                      {tr('Cancelar')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-acao"
                      disabled={impBusy || !impPreview.stats.validRows || (impPreview.requiresHumanReview && !reviewedPdf)}
                      onClick={commitImport}
                    >
                      {impBusy ? tr('Importando…') : tr('Confirmar ({{n}} válidas)', { n: impPreview.stats.validRows })}
                    </button>
                  </div>
                </div>

                {impPreview.requiresHumanReview && (
                  <label className="trk-check-row">
                    <input type="checkbox" checked={reviewedPdf} onChange={(e) => setReviewedPdf(e.target.checked)} /> {tr('Conferi os valores extraídos com o PDF original.')}
                  </label>
                )}

                <details className="trk-mapping">
                  <summary>{tr('Revisar colunas do relatório')}</summary>
                  <div className="sys-form-grid">
                    <label>
                      {tr('Plataforma')}
                      <select disabled={impBusy} value={impPreview.platform} onChange={(e) => reviseMapping(impPreview.mapping, e.target.value)}>
                        <option value="other">{tr('Outra plataforma')}</option>
                        {Object.entries(PROVIDER_LABELS).map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {tr('Aplicar modelo salvo')}
                      <select
                        disabled={impBusy}
                        value=""
                        onChange={(e) => {
                          const template = data.mappingTemplates.find((t: any) => t.id === e.target.value);
                          if (template) reviseMapping(JSON.parse(template.mapping_json), template.platform);
                        }}
                      >
                        <option value="">{tr('Selecione um modelo')}</option>
                        {(data?.mappingTemplates || []).map((t: any) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="sys-form-grid">
                    {Object.entries({
                      campaign: tr('Campanha'),
                      date: tr('Data'),
                      spend: tr('Gasto'),
                      clicks: tr('Cliques'),
                      impressions: tr('Impressões'),
                      conversions: tr('Conversões'),
                      reported_revenue: tr('Receita informada'),
                      currency: tr('Moeda'),
                      ad_group: tr('Grupo de anúncios'),
                      ad: tr('Anúncio'),
                      keyword: tr('Palavra-chave'),
                      search_term: tr('Termo de pesquisa'),
                    }).map(([field, label]) => (
                      <label key={field}>
                        {label}
                        <select
                          disabled={impBusy}
                          value={impPreview.mapping[field] || ''}
                          onChange={(e) => reviseMapping({ ...impPreview.mapping, [field]: e.target.value })}
                        >
                          <option value="">{tr('Ignorar')}</option>
                          {impPreview.headers.map((h: string) => (
                            <option key={h}>{h}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  <form
                    className="cli360-task-form"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const r = await fetch('/api/tracking/v3/import-templates', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ name: mappingName, platform: impPreview.platform, mapping: impPreview.mapping }),
                      });
                      if (!r.ok) return toast(tr('Falha ao salvar o modelo.'));
                      setMappingName('');
                      await load();
                      toast(tr('Modelo de colunas salvo.'));
                    }}
                  >
                    <input aria-label={tr('Nome do modelo')} placeholder={tr('Nome do modelo de colunas')} required value={mappingName} onChange={(e) => setMappingName(e.target.value)} />
                    <button type="submit" className="btn">
                      {tr('Salvar modelo')}
                    </button>
                  </form>
                </details>

                {impPreview.warnings?.length > 0 && (
                  <div className="trk-note">
                    {impPreview.warnings.map((w: string, i: number) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                )}

                <div className="trk-tbl-sub">
                  {tr('Válidas:')} <b className="mono">{impPreview.stats.validRows}</b> · {tr('Inválidas:')} <b className="mono">{impPreview.stats.invalidRows}</b> · {tr('Totais ignorados:')}{' '}
                  <b className="mono">{impPreview.stats.skippedTotals}</b> · {tr('Duplicadas:')} <b className="mono">{impPreview.stats.duplicateRows}</b> · {tr('Gasto total:')}{' '}
                  <b className="mono">{money(impPreview.stats.totalSpend, impPreview.currency)}</b>
                </div>

                <div className="trk-table-wrap">
                  <table className="trk-tbl">
                    <thead>
                      <tr>
                        <th>{tr('Campanha')}</th>
                        <th>{tr('Data')}</th>
                        <th>{tr('Dimensão')}</th>
                        <th className="r">{tr('Gasto')}</th>
                        <th className="r">{tr('Cliques')}</th>
                        <th className="r">{tr('Conv.')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(impPreview.previewRows || []).slice(0, 8).map((r: any, idx: number) => (
                        <tr key={idx}>
                          <td>{r.campaign}</td>
                          <td className="mono">{r.date || tr('agregado')}</td>
                          <td>{r.searchTerm || r.keyword || r.ad || r.adGroup || '—'}</td>
                          <td className="r mono">{money(r.spend, r.currency)}</td>
                          <td className="r mono">{r.clicks}</td>
                          <td className="r mono">{r.conversions}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>{tr('Histórico de Importações ({{n}})', { n: (data?.imports || []).length })}</h3>
                <p>{tr('Desfaça qualquer importação sem apagar dados de outras fontes ou analise direto na Consulta.')}</p>
              </div>
            </div>
            {!(data?.imports || []).length ? (
              <p className="cli-d-muted">{tr('Nenhum relatório importado ainda.')}</p>
            ) : (
              <div className="trk-flat-list">
                {(data?.imports || []).map((imp: any) => (
                  <div key={imp.id} className="trk-flat-item">
                    <div className="trk-flat-main">
                      <strong>{imp.filename}</strong>
                      <span>
                        {tr('{{plataforma}} · {{inicio}} a {{fim}} · {{count}} linhas', { plataforma: PROVIDER_LABELS[imp.platform] || imp.platform, inicio: imp.period_start, fim: imp.period_end, count: imp.valid_rows })} · <b>{imp.status}</b>
                      </span>
                    </div>
                    <div className="trk-inline-actions">
                      <button
                        type="button"
                        className="btn btn-quieto"
                        onClick={() => askConsult(tr('Compare o relatório {{id}} importado "{{arquivo}}" ({{plataforma}}) com minhas vendas reais no CRM.', { id: imp.id, arquivo: imp.filename, plataforma: imp.platform }))}
                      >
                        <Bot size={13} /> {tr('Analisar')}
                      </button>
                      {imp.status === 'committed' && (
                        <button type="button" className="btn" onClick={() => revertImport(imp.id)}>
                          <RotateCcw size={13} /> {tr('Desfazer')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* === ABA 6: INSTALAÇÃO GUIADA EM 3 PASSOS (FORMULÁRIOS RECOLHIDOS POR PADRÃO) === */}
      {sub === 'instalacao' && (
        <section className="trk-panel trk-setup">
          {/* Passo 01: Endereço público HTTPS & WhatsApp */}
          <div className="trk-setup-step">
            <div className="trk-setup-n mono">01</div>
            <div className="trk-setup-body trk-setup-full">
              <div className="trk-panel-head trk-w100">
                <div>
                  <h3>{tr('Coletor público HTTPS & WhatsApp')}</h3>
                  <p>
                    {tr('Endereço atual:')} <b className="mono">{cfgForm.publicBaseUrl || tr('Local (pendente HTTPS)')}</b>{' · WhatsApp: '}
                    <b className="mono">{cfgForm.waNumber || tr('Não configurado')}</b>
                  </p>
                </div>
                <button type="button" className="btn" onClick={() => setShowPublicCfgForm((v) => !v)}>
                  <Settings2 size={14} /> {showPublicCfgForm ? tr('Fechar') : tr('Configurar')}
                </button>
              </div>

              {showPublicCfgForm && (
                <form
                  className="proposal-fields trk-inline-form trk-w100"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const saved = await fetch('/api/tracking/config', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(cfgForm),
                    });
                    if (!saved.ok) return toast((await saved.json()).error);
                    toast(tr('Configuração pública salva.'));
                    setShowPublicCfgForm(false);
                    await load();
                  }}
                >
                  <div className="sys-form-grid">
                    <label>
                      {tr('Endereço HTTPS do coletor público')}
                      <input
                        className="input mono"
                        value={cfgForm.publicBaseUrl}
                        onChange={(e) => setCfgForm({ ...cfgForm, publicBaseUrl: e.target.value })}
                        placeholder={tr('https://track.seudominio.com.br')}
                      />
                    </label>
                    <label>
                      {tr('WhatsApp de destino dos redirecionamentos')}
                      <input
                        className="input mono"
                        value={cfgForm.waNumber}
                        onChange={(e) => setCfgForm({ ...cfgForm, waNumber: e.target.value })}
                        placeholder="5511999999999"
                      />
                    </label>
                  </div>
                  <div>
                    <button type="submit" className="btn btn-acao">
                      {tr('Salvar endereço público')}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Passo 02: Sites e Snippet do SDK Universal */}
          <div className="trk-setup-step">
            <div className="trk-setup-n mono">02</div>
            <div className="trk-setup-body trk-setup-full">
              <div className="trk-panel-head trk-w100">
                <div>
                  <h3>{tr('Sites & SDK Universal ({{n}})', { n: (health?.sites || []).length })}</h3>
                  <p>{tr('Cada site recebe uma chave pública isolada que nunca concede acesso administrativo ao CRM.')}</p>
                </div>
                <button type="button" className="btn btn-acao" onClick={() => setShowNewSiteForm((v) => !v)}>
                  <Plus size={14} /> {showNewSiteForm ? tr('Cancelar') : tr('Cadastrar site')}
                </button>
              </div>

              {showNewSiteForm && (
                <form
                  className="cli360-task-form trk-w100"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const r = await fetch('/api/tracking/v3/sites', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(siteForm),
                    });
                    const out = await r.json();
                    if (!r.ok || !out.ok) return toast(out.error || tr('Erro ao cadastrar site.'));
                    setSiteForm({ name: '', domain: '' });
                    setShowNewSiteForm(false);
                    toast(tr('Site cadastrado.'));
                    await load();
                  }}
                >
                  <input className="input" required placeholder={tr('Nome (ex.: Site Principal)')} value={siteForm.name} onChange={(e) => setSiteForm({ ...siteForm, name: e.target.value })} />
                  <input
                    className="input"
                    required
                    placeholder={tr('Domínio (ex.: minhaempresa.com.br)')}
                    value={siteForm.domain}
                    onChange={(e) => setSiteForm({ ...siteForm, domain: e.target.value })}
                  />
                  <button type="submit" className="btn btn-acao">
                    {tr('Salvar site')}
                  </button>
                </form>
              )}

              {(health?.sites || []).length === 0 ? (
                <p className="cli-d-muted">{tr('Nenhum site cadastrado ainda. Clique em “Cadastrar site” para gerar o snippet do SDK.')}</p>
              ) : (
                <div className="trk-flat-list trk-w100">
                  {(health?.sites || []).map((s: any) => {
                    const snippet = `<script async src="${comUnidade(`${basePublic}/t/sdk.js?key=${s.public_key}`)}"></script>`;
                    return (
                      <div key={s.id} className="trk-site-row">
                        <div className="trk-flat-item">
                          <div className="trk-flat-main">
                            <strong>{s.name}</strong>
                            <span className="mono">
                              {tr('{{dominio}} · chave {{chave}}', { dominio: s.domain, chave: s.public_key })}
                            </span>
                          </div>
                          <div className="trk-inline-actions">
                            <button type="button" className="btn" onClick={() => fireSandboxTest(s.public_key)}>
                              <Activity size={13} /> {tr('Testar isolado')}
                            </button>
                            <button type="button" className="btn" onClick={() => copyText(snippet, s.id)}>
                              {copiedKey === s.id ? <Check size={13} /> : <Copy size={13} />} {tr('Copiar SDK')}
                            </button>
                          </div>
                        </div>
                        <div className="trk-code">
                          <code className="mono">{snippet}</code>
                        </div>
                        {Boolean(s.consent_mode) && (
                          <p className="trk-setup-hint">
                            {tr('Após aceite no site, libere a coleta com')} <code>window.__ZAPFLOW_CONSENT__ = true; window.ZapFlowTrack?.grantConsent()</code>. {/* i18n-ignore */}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {testResult && <p className="trk-setup-hint">{testResult}</p>}
            </div>
          </div>

          {/* Passo 03: Diagnóstico & Eventos Recebidos */}
          <div className="trk-setup-step">
            <div className="trk-setup-n mono">03</div>
            <div className="trk-setup-body trk-setup-full">
              <div className="trk-panel-head trk-w100">
                <div>
                  <h3>{tr('Diagnóstico & Eventos Recebidos ({{n}})', { n: recentEvents.length })}</h3>
                  <p>{tr('Eventos de teste ficam isolados em sandbox e não contaminam produção.')}</p>
                </div>
                <button type="button" className="btn" onClick={() => fireSandboxTest('zf_public')}>
                  <Send size={13} /> {tr('Disparar teste')}
                </button>
              </div>

              {health?.alerts?.length > 0 && (
                <ul className="trk-diag-alerts trk-w100">
                  {health.alerts.map((a: string, i: number) => (
                    <li key={i}>
                      <span className="trk-diag-dot" aria-hidden="true" />
                      <span>{a}</span>
                    </li>
                  ))}
                </ul>
              )}

              {recentEvents.length === 0 ? (
                <p className="cli-d-muted">{tr('Nenhum evento recebido pelo SDK ainda. Clique em “Disparar teste” para validar o coletor.')}</p>
              ) : (
                <div className="trk-flat-list trk-w100">
                  {recentEvents.slice(0, 12).map((ev: any) => (
                    <div key={ev.id} className="trk-flat-item">
                      <div className="trk-flat-main">
                        <strong>
                          {ev.event_name} {ev.is_test ? tr('(sandbox)') : ''}
                        </strong>
                        <span className="mono">
                          {ev.utm_source || tr('direto')} / {ev.utm_campaign || '—'} · {fmtDateTime(ev.created_at)}
                        </span>
                      </div>
                      <span className="selo">{ev.contact_id ? tr('Identificado') : tr('Anônimo')}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {createMode && renderCreateDrawer()}
    </div>
  );
}
