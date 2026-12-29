import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Bot,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Factory,
  FileText,
  Layers,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShoppingCart,
  Sliders,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { QuandoVendido } from './QuandoVendido';
import type { BootstrapData } from '../types';
import { LiquidWave, SegmentBlocks } from './BentoWidgets';
import { emitZapFlowSync, subscribeZapFlowSync } from '../lib/liveSync';
import { tr, dateLocale } from '../i18n';

type CatSubTab = 'itens' | 'estoque' | 'fornecedores' | 'reposicao' | 'movimentacoes';
type DrawerMode =
  | null
  | 'product_form'
  | 'product_detail'
  | 'categories'
  | 'movement'
  | 'supplier_form'
  | 'link_supplier'
  | 'automation'
  | 'daily_report';

const TYPE_LABELS: Record<string, string> = {
  physical: tr('Produto físico'),
  service: tr('Serviço'),
  digital: tr('Digital'),
  raw_material: tr('Insumo / Matéria-prima'),
  composite: tr('Produto composto'),
  kit: tr('Kit / Combo'),
};

const UNIT_OPTIONS = [
  { value: 'un', label: tr('un (Unidade)') },
  { value: 'kg', label: tr('kg (Quilograma)') },
  { value: 'g', label: tr('g (Grama)') },
  { value: 'mg', label: tr('mg (Miligrama)') },
  { value: 't', label: tr('t (Tonelada)') },
  { value: 'l', label: tr('l (Litro)') },
  { value: 'ml', label: tr('ml (Mililitro)') },
  { value: 'm', label: tr('m (Metro)') },
  { value: 'cm', label: tr('cm (Centímetro)') },
  { value: 'm2', label: tr('m² (Metro quadrado)') },
  { value: 'sc', label: tr('sc (Saco)') },
  { value: 'cx', label: tr('cx (Caixa)') },
  { value: 'pct', label: tr('pct (Pacote)') },
  { value: 'hr', label: tr('hr (Hora)') },
  { value: 'srv', label: tr('srv (Serviço)') },
];

const MOV_LABELS: Record<string, { label: string; tone: 'ok' | 'alerta' | 'warn' | 'muted' }> = {
  in: { label: tr('Entrada'), tone: 'ok' },
  out: { label: tr('Saída'), tone: 'warn' },
  reserve: { label: tr('Reserva'), tone: 'warn' },
  release: { label: tr('Liberação'), tone: 'muted' },
  consume: { label: tr('Consumo'), tone: 'warn' },
  adjust: { label: tr('Ajuste'), tone: 'muted' },
  loss: { label: tr('Perda'), tone: 'alerta' },
  return: { label: tr('Devolução'), tone: 'ok' },
};

const fmtMoney = (v: number) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });

const fmtDate = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
  return d.toLocaleString(dateLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

interface Props {
  bootstrapData: BootstrapData;
  reloadBootstrap: () => Promise<void>;
  toast: (msg: string) => void;
  openProposals: () => void;
  openConsult: (prompt: string) => void;
}

export function CatalogModule({ bootstrapData, reloadBootstrap, toast, openProposals, openConsult }: Props) {
  const [sub, setSub] = useState<CatSubTab>('itens');
  const [ov, setOv] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [drawer, setDrawer] = useState<DrawerMode>(null);

  // Filtros
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [movFilter, setMovFilter] = useState('all');

  // Seleção & edição
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  // Item do catálogo da empresa: nome, categoria e descrição travados aqui.
  const daEmpresa = Boolean(editingProductId && (ov?.products || []).find((p: any) => p.id === editingProductId)?.catalogo_id);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [showAdvancedForm, setShowAdvancedForm] = useState(false);

  // Form produto progressivo
  const [prodForm, setProdForm] = useState({
    name: '',
    item_type: 'physical',
    category: '',
    newCategoryInline: '',
    price: '',
    cost: '',
    unit: 'un',
    track_stock: true,
    stock: '0',
    min_stock: '5',
    lead_time_days: '2',
    supplier_id: '',
    sku: '',
    barcode: '',
    image_url: '',
    availability: 'available',
    description: '',
    pitch: '',
    variants: [] as { id?: string; name: string; sku: string; price: string; cost: string; stock: string }[],
    components: [] as { component_product_id: string; quantity: string; unit: string; waste_pct: string }[],
  });

  // Form categorias
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  // Form movimentação manual de estoque
  const [movForm, setMovForm] = useState({
    product_id: '',
    movement_type: 'in',
    quantity: '1',
    unit_cost: '',
    notes: '',
  });

  // Form fornecedor
  const [editingSupId, setEditingSupId] = useState<string | null>(null);
  const [supForm, setSupForm] = useState({
    name: '',
    phone: '',
    email: '',
    contact_name: '',
    category: 'Insumos',
    payment_terms: '',
    default_lead_time_days: '2',
    min_order_value: '0',
    authorized_auto_buy: false,
    availability_note: '',
    notes: '',
  });

  // Form vincular fornecedor a produto
  const [linkSupForm, setLinkSupForm] = useState({
    supplier_id: '',
    purchase_price: '',
    min_order_qty: '1',
    lead_time_days: '2',
    commercial_terms: '',
    availability_status: 'available',
    is_preferred: true,
  });

  // Form automação
  const [autoForm, setAutoForm] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async (propagate = false) => {
    try {
      const r = await fetch('/api/catalog/v3/overview');
      const out = await r.json();
      if (out.ok) {
        setOv(out);
        setAutoForm(out.settings);
        if (selectedProduct) {
          const refreshed = (out.products || []).find((p: any) => p.id === selectedProduct.id);
          if (refreshed) setSelectedProduct(refreshed);
        }
      }
      if (propagate) {
        await reloadBootstrap();
        emitZapFlowSync(['catalog', 'finance', 'kanban', 'dashboard']);
      }
    } catch {
      toast(tr('Falha ao carregar o Catálogo.'));
    } finally {
      setLoading(false);
    }
  }, [reloadBootstrap, selectedProduct, toast]);

  useEffect(() => {
    loadAll(false);
  }, []);

  useEffect(() => {
    return subscribeZapFlowSync(({ domains }) => {
      if (domains.includes('all') || domains.includes('kanban') || domains.includes('orders') || domains.includes('finance')) {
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

  const products: any[] = ov?.products || [];
  const categories: any[] = ov?.categories || [];
  const suppliers: any[] = ov?.suppliers || [];
  const restock = ov?.restock || { suggestions: [], bySupplier: [], totalItemsToRestock: 0, totalEstimatedBrl: 0 };
  const purchaseOrders: any[] = ov?.purchaseOrders || [];
  const movements: any[] = ov?.movements || [];
  const settings = ov?.settings || { allowNegativeStock: false, reserveOnPendingOrder: true };
  const dailyReport = ov?.dailyReport || null;
  const automationRuns: any[] = ov?.automationRuns || [];

  const controlledProducts = useMemo(() => products.filter((p) => p.track_stock === 1 && !['composite', 'kit'].includes(p.item_type)), [products]);
  const unlimitedProducts = useMemo(() => products.filter((p) => p.track_stock === 0 || ['service', 'digital'].includes(p.item_type)), [products]);
  const compositeProducts = useMemo(() => products.filter((p) => ['composite', 'kit'].includes(p.item_type)), [products]);
  const lowStockCount = useMemo(() => controlledProducts.filter((p) => p.is_low_stock).length, [controlledProducts]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (typeFilter !== 'all' && p.item_type !== typeFilter) return false;
      if (catFilter !== 'all' && p.category !== catFilter) return false;
      if (!q) return true;
      return (
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.sku || '').toLowerCase().includes(q) ||
        String(p.barcode || '').toLowerCase().includes(q) ||
        String(p.category || '').toLowerCase().includes(q) ||
        String(p.description || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, typeFilter, catFilter]);

  const filteredMovements = useMemo(
    () => movements.filter((m) => movFilter === 'all' || m.movement_type === movFilter),
    [movements, movFilter]
  );

  // Abre cadastro limpo ou preenchido para edição
  const openProductDrawer = (prod?: any) => {
    if (prod) {
      setEditingProductId(prod.id);
      setProdForm({
        name: prod.name || '',
        item_type: prod.item_type || 'physical',
        category: prod.category || categories[0]?.name || 'Geral',
        newCategoryInline: '',
        price: String(prod.price ?? ''),
        cost: String(prod.cost ?? ''),
        unit: prod.unit || 'un',
        track_stock: Boolean(prod.track_stock),
        stock: String(prod.stock >= 0 ? prod.stock : 0),
        min_stock: String(prod.min_stock ?? 5),
        lead_time_days: String(prod.lead_time_days ?? 2),
        supplier_id: prod.supplier_id || '',
        sku: prod.sku || '',
        barcode: prod.barcode || '',
        image_url: prod.image_url || '',
        availability: prod.availability || 'available',
        description: prod.description || '',
        pitch: prod.pitch || '',
        variants: (prod.variants || []).map((v: any) => ({
          id: v.id,
          name: v.name || '',
          sku: v.sku || '',
          price: String(v.price ?? ''),
          cost: String(v.cost ?? ''),
          stock: String(v.stock ?? 0),
        })),
        components: (prod.components || []).map((c: any) => ({
          component_product_id: c.component_product_id,
          quantity: String(c.quantity ?? 1),
          unit: c.unit || c.component_unit || 'un',
          waste_pct: String(c.waste_pct ?? 0),
        })),
      });
    } else {
      setEditingProductId(null);
      setProdForm({
        name: '',
        item_type: 'physical',
        category: categories[0]?.name || 'Geral',
        newCategoryInline: '',
        price: '',
        cost: '',
        unit: 'un',
        track_stock: true,
        stock: '0',
        min_stock: '5',
        lead_time_days: '2',
        supplier_id: '',
        sku: '',
        barcode: '',
        image_url: '',
        availability: 'available',
        description: '',
        pitch: '',
        variants: [],
        components: [],
      });
    }
    setShowAdvancedForm(false);
    setDrawer('product_form');
  };

  // Estimativa ao vivo de custo e margem no formulário
  const estimatedFormCost = useMemo(() => {
    if (['composite', 'kit'].includes(prodForm.item_type) && prodForm.components.length > 0) {
      let sum = 0;
      for (const line of prodForm.components) {
        const comp = products.find((p) => p.id === line.component_product_id);
        if (!comp) continue;
        let qty = Number(line.quantity || 0);
        const from = (line.unit || comp.unit || 'un').toLowerCase();
        const to = (comp.unit || 'un').toLowerCase();
        if (from === 'g' && to === 'kg') qty = qty / 1000;
        else if (from === 'kg' && to === 'g') qty = qty * 1000;
        else if (from === 'ml' && to === 'l') qty = qty / 1000;
        else if (from === 'l' && to === 'ml') qty = qty * 1000;
        else if (from === 'cm' && to === 'm') qty = qty / 100;
        else if (from === 'm' && to === 'cm') qty = qty * 100;
        const waste = 1 + Number(line.waste_pct || 0) / 100;
        sum += qty * waste * Number(comp.cost || 0);
      }
      return Math.round(sum * 100) / 100;
    }
    return Number(prodForm.cost || 0);
  }, [prodForm.item_type, prodForm.components, prodForm.cost, products]);

  const estimatedFormPrice = Number(prodForm.price || 0);
  const estimatedMarginPct =
    estimatedFormPrice > 0 ? Math.round(((estimatedFormPrice - estimatedFormCost) / estimatedFormPrice) * 1000) / 10 : null;

  const isServiceOrDigital = prodForm.item_type === 'service' || prodForm.item_type === 'digital';
  const isCompositeOrKit = prodForm.item_type === 'composite' || prodForm.item_type === 'kit';

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodForm.name.trim()) return;
    setBusy(true);
    try {
      const chosenCategory = prodForm.newCategoryInline.trim() || prodForm.category || 'Geral';
      const payload = {
        name: prodForm.name.trim(),
        item_type: prodForm.item_type,
        category: chosenCategory,
        price: Number(prodForm.price || 0),
        cost: isCompositeOrKit && prodForm.components.length > 0 ? estimatedFormCost : Number(prodForm.cost || 0),
        unit: prodForm.unit || 'un',
        track_stock: isServiceOrDigital || isCompositeOrKit ? false : prodForm.track_stock,
        stock: isServiceOrDigital || isCompositeOrKit ? -1 : Number(prodForm.stock || 0),
        min_stock: isServiceOrDigital || isCompositeOrKit ? 0 : Number(prodForm.min_stock || 0),
        lead_time_days: Number(prodForm.lead_time_days || 2),
        supplier_id: prodForm.supplier_id || null,
        sku: prodForm.sku.trim(),
        barcode: prodForm.barcode.trim(),
        image_url: prodForm.image_url.trim(),
        availability: prodForm.availability,
        description: prodForm.description.trim(),
        pitch: prodForm.pitch.trim(),
        variants: prodForm.variants
          .filter((v) => v.name.trim())
          .map((v) => ({
            id: v.id,
            name: v.name.trim(),
            sku: v.sku.trim(),
            price: Number(v.price || prodForm.price || 0),
            cost: Number(v.cost || prodForm.cost || 0),
            stock: Number(v.stock || 0),
            active: true,
          })),
        components: isCompositeOrKit
          ? prodForm.components
              .filter((c) => c.component_product_id && Number(c.quantity) > 0)
              .map((c) => ({
                component_product_id: c.component_product_id,
                quantity: Number(c.quantity),
                unit: c.unit,
                waste_pct: Number(c.waste_pct || 0),
              }))
          : [],
      };
      const url = editingProductId ? `/api/catalog/v3/products/${editingProductId}` : '/api/catalog/v3/products';
      const method = editingProductId ? 'PATCH' : 'POST';
      const r = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) {
        toast(out.error || tr('Erro ao salvar item.'));
        return;
      }
      setDrawer(null);
      await loadAll(true);
      toast(editingProductId ? tr('Item atualizado no catálogo.') : tr('Item criado no catálogo.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (patch: Record<string, any>, msg = tr('Política atualizada.')) => {
    const r = await fetch('/api/catalog/v3/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const out = await r.json();
    if (out.ok) {
      await loadAll(false);
      toast(msg);
    }
  };

  return (
    <div className="miolo trk" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* ================================================================ */}
      {/* CARDS DO TOPO — VISUAL PRESERVADO INTACTO CONFORME SOLICITADO    */}
      {/* ================================================================ */}
      <div className="bento-grid-3">
        {/* Catálogo 1: Itens ativos + Blocos de distribuição */}
        <article className="bento-card">
          <div className="bento-head">
            <div>
              <div className="bento-title">{tr('Itens no catálogo')}</div>
              <div className="bento-sub">{tr('Produtos e serviços')}</div>
            </div>
            <button className="bento-arrow" type="button" onClick={() => openProductDrawer()} aria-label={tr('Novo item')}>
              <Plus size={15} />
            </button>
          </div>
          <div className="bento-big">{products.length || bootstrapData.products.length}</div>
          <SegmentBlocks filled={Math.min(5, products.length || bootstrapData.products.length)} total={5} color="var(--azul-eletrico)" />
        </article>

        {/* Catálogo 2: Estoque vivo + Onda Líquida */}
        <article className="bento-card">
          <LiquidWave color={lowStockCount > 0 ? 'var(--alerta)' : 'var(--azul-eletrico)'} />
          <div className="bento-head">
            <div>
              <div className="bento-title">{tr('Estoque monitorado')}</div>
              <div className="bento-sub">{tr('{{count}} item(ns) em alerta', { count: lowStockCount })}</div>
            </div>
            <span className={`selo ${lowStockCount > 0 ? 'selo-alerta' : 'selo-ok'}`}>
              {lowStockCount > 0 ? tr('Repor') : 'OK'}
            </span>
          </div>
          <div className="bento-big">{controlledProducts.length}</div>
          <div className="bento-meta-row">
            <div><span className="bento-meta-k">{tr('Ilimitados')}</span><span className="bento-meta-v">{unlimitedProducts.length}</span></div>
            <div><span className="bento-meta-k">{tr('Controlados')}</span><span className="bento-meta-v">{controlledProducts.length}</span></div>
          </div>
        </article>

        {/* Catálogo 3: Propostas WhatsApp (dados reais) */}
        <article className="bento-card bento-dark-accent">
          <div className="bento-head">
            <div>
              <div className="bento-title">{tr('Propostas geradas')}</div>
              <div className="bento-sub">
                {tr('{{enviadas}} enviada(s) · {{aceitas}} aceita(s)', { enviadas: bootstrapData.unifiedMetrics?.proposals.sent ?? 0, aceitas: bootstrapData.unifiedMetrics?.proposals.accepted ?? 0 })}
              </div>
            </div>
            <button className="bento-arrow" type="button" onClick={openProposals} aria-label={tr('Abrir Propostas')}>
              <FileText size={14} />
            </button>
          </div>
          <div className="bento-big">{bootstrapData.proposals.length}</div>
          <div className="bento-meta-row">
            <div><span className="bento-meta-k">{tr('Rascunhos')}</span><span className="bento-meta-v mono">{bootstrapData.unifiedMetrics?.proposals.draft ?? 0}</span></div>
            <div><span className="bento-meta-k">{tr('Em aberto')}</span><span className="bento-meta-v mono">{fmtMoney(bootstrapData.unifiedMetrics?.proposals.openValueBrl ?? 0)}</span></div>
          </div>
        </article>
      </div>

      {/* ================================================================ */}
      {/* SUB-ABAS LIMPAS DO CATÁLOGO 3.0                                  */}
      {/* ================================================================ */}
      <div className="trk-toolbar">
        <div className="segmentado" role="tablist" aria-label={tr('Seções do Catálogo')}>
          {(
            [
              ['itens', tr('Produtos & Serviços ({{n}})', { n: products.length })],
              ['estoque', `${tr('Estoque')}${lowStockCount ? ` (${lowStockCount})` : ''}`],
              ['fornecedores', tr('Fornecedores ({{n}})', { n: suppliers.length })],
              ['reposicao', `${tr('Compras & Reposição')}${restock.totalItemsToRestock ? ` (${restock.totalItemsToRestock})` : ''}`],
              ['movimentacoes', tr('Movimentações')],
            ] as [CatSubTab, string][]
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={sub === id} className={sub === id ? 'active' : ''} onClick={() => setSub(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="trk-toolbar-right">
          <button type="button" className="btn" onClick={() => setDrawer('categories')}>
            <Tag size={14} /> {tr('Categorias ({{n}})', { n: categories.length })}
          </button>
          <button type="button" className="btn" onClick={() => setDrawer('daily_report')}>
            <ClipboardList size={14} /> {tr('Relatório do dia')}
          </button>
          <button type="button" className="btn btn-acao" onClick={() => openProductDrawer()}>
            <Plus size={15} /> {tr('Novo item')}
          </button>
        </div>
      </div>

      {loading && !ov && <div className="fin-skeleton fin-skeleton-lg" />}

      {/* ================================================================ */}
      {/* SUB-ABA 1: PRODUTOS & SERVIÇOS (QUALQUER SEGMENTO / CATEGORIAS)  */}
      {/* ================================================================ */}
      {sub === 'itens' && ov && (
        <section className="trk-panel">
          <div className="trk-panel-head trk-jr-toolbar">
            <div className="cli-chips">
              {(
                [
                  ['all', tr('Todos')],
                  ['physical', tr('Físicos')],
                  ['service', tr('Serviços')],
                  ['digital', tr('Digitais')],
                  ['raw_material', tr('Insumos')],
                  ['composite', tr('Compostos')],
                  ['kit', tr('Kits')],
                ] as [string, string][]
              ).map(([k, lbl]) => (
                <button key={k} type="button" className={`cli-chip ${typeFilter === k ? 'on' : ''}`} onClick={() => setTypeFilter(k)}>
                  {lbl}
                </button>
              ))}
            </div>

            <div className="trk-inline-actions">
              <label className="kb-search">
                <Search size={14} />
                <input
                  type="search"
                  placeholder={tr('Buscar nome, SKU ou código...')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <select className="trk-assign-select" aria-label={tr('Filtrar categoria')} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                <option value="all">{tr('Todas categorias')}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>{c.name} ({c.itemsCount})</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-quieto"
                onClick={() => openConsult(tr('Quais produtos do catálogo possuem maior margem e quais vendem muito com baixa rentabilidade?'))}
              >
                <Bot size={13} /> {tr('Analisar margens')}
              </button>
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="fin-empty-rich">
              <span className="fin-empty-ico"><Package size={20} /></span>
              <h4>{tr('Nenhum item encontrado neste filtro')}</h4>
              <p>{tr('Cadastre produtos físicos, serviços, insumos, produtos compostos ou kits com as categorias do seu próprio negócio.')}</p>
              <button type="button" className="btn btn-acao" onClick={() => openProductDrawer()}>
                <Plus size={14} /> {tr('Cadastrar item')}
              </button>
            </div>
          ) : (
            <div className="cat-grade">
              {filteredProducts.map((p) => {
                const cap = p.production_capacity;
                const stockText =
                  p.availability === 'paused'
                    ? tr('Pausado')
                    : cap
                      ? cap.unlimited
                        ? tr('Sob demanda')
                        : tr('Produzível: {{n}}', { n: cap.producibleUnits })
                      : !p.track_stock
                        ? TYPE_LABELS[p.item_type] || tr('Serviço')
                        : tr('Livre: {{qtd}} {{unidade}}', { qtd: p.available_stock, unidade: p.unit });
                const toneClass =
                  p.availability === 'paused'
                    ? 'selo-alerta'
                    : p.is_low_stock || (cap && !cap.unlimited && cap.producibleUnits === 0)
                      ? 'selo-alerta'
                      : !p.track_stock
                        ? 'selo-info'
                        : 'selo-ok';

                return (
                  <article key={p.id} className="cat-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span className="selo selo-lilas">{p.category}</span>
                        <span className="cat-type-tag">{TYPE_LABELS[p.item_type] || p.item_type}</span>
                      </div>
                      <span className={`selo ${toneClass} mono`}>{stockText}</span>
                    </div>

                    {p.image_url && (
                      <div className="cat-thumb">
                        <img src={p.image_url} alt={p.name} width={320} height={110} />
                      </div>
                    )}

                    <strong style={{ fontSize: 15.5, lineHeight: 1.25 }}>{p.name}</strong>
                    {p.sku && <span className="mono" style={{ fontSize: 11, color: 'var(--tinta-3)' }}>{tr('SKU: {{sku}}', { sku: p.sku })}</span>}
                    <p style={{ fontSize: 13, color: 'var(--tinta-2)', flex: 1, margin: 0 }}>
                      {p.description || tr('Sem descrição cadastrada.')}
                    </p>

                    <div className="cat-cost-row">
                      <span>{tr('Custo:')} <b className="mono">{fmtMoney(p.cost)}</b></span>
                      <span>{tr('Margem:')} <b className="mono">{p.marginPct !== null ? `${p.marginPct}%` : '—'}</b></span>
                      {p.components?.length > 0 && <span>{tr('{{count}} insumo(s)', { count: p.components.length })}</span>}
                      {p.variants?.length > 0 && <span>{tr('{{count}} variação(ões)', { count: p.variants.length })}</span>}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingTop: 10, borderTop: '1px solid var(--linha)' }}>
                      <span className="mono" style={{ fontSize: 17, fontWeight: 800, color: 'var(--tinta-1)' }}>
                        {fmtMoney(p.price)}<small style={{ fontSize: 11, fontWeight: 500, color: 'var(--tinta-3)' }}>/{p.unit}</small>
                      </span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          className="btn"
                          type="button"
                          style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                          onClick={() => {
                            setSelectedProduct(p);
                            setDrawer('product_detail');
                          }}
                        >
                          {tr('Detalhes')}
                        </button>
                        <button
                          className="btn btn-quieto"
                          type="button"
                          style={{ minHeight: 32, padding: '4px 8px' }}
                          aria-label={tr('Editar {{nome}}', { nome: p.name })}
                          onClick={() => openProductDrawer(p)}
                        >
                          <Pencil size={13} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ================================================================ */}
      {/* SUB-ABA 2: ESTOQUE AUTOMATIZADO + CAPACIDADE DE PRODUÇÃO         */}
      {/* ================================================================ */}
      {sub === 'estoque' && ov && (
        <div className="fin-main-grid">
          <section className="trk-panel">
            <div className="trk-panel-head trk-jr-toolbar">
              <div>
                <h3>{tr('Posição de estoque')}</h3>
                <p>{tr('Saldo total, reservas em pedidos pendentes e disponível líquido para venda ou produção.')}</p>
              </div>
              <div className="trk-inline-actions">
                <label className="trk-check-row" style={{ fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.reserveOnPendingOrder)}
                    onChange={(e) => handleSaveSettings({ reserveOnPendingOrder: e.target.checked }, tr('Política de reserva atualizada.'))}
                  />
                  {tr('Reservar em pedidos pendentes')}
                </label>
                <label className="trk-check-row" style={{ fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.allowNegativeStock)}
                    onChange={(e) => handleSaveSettings({ allowNegativeStock: e.target.checked }, tr('Política de estoque negativo atualizada.'))}
                  />
                  {tr('Permitir estoque negativo')}
                </label>
                <button
                  type="button"
                  className="btn btn-acao"
                  onClick={() => {
                    setMovForm({ product_id: controlledProducts[0]?.id || '', movement_type: 'in', quantity: '1', unit_cost: '', notes: '' });
                    setDrawer('movement');
                  }}
                >
                  <ArrowDownUp size={14} /> {tr('Movimentar')}
                </button>
              </div>
            </div>

            {controlledProducts.length === 0 ? (
              <div className="fin-empty-rich">
                <h4>{tr('Nenhum item com controle de estoque')}</h4>
                <p>{tr('Cadastre produtos físicos ou matérias-primas para controlar entradas, reservas, baixas e alertas de mínimo.')}</p>
              </div>
            ) : (
              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr>
                      <th>{tr('Item')}</th>
                      <th>{tr('Tipo')}</th>
                      <th className="r">{tr('Total')}</th>
                      <th className="r">{tr('Reservado')}</th>
                      <th className="r">{tr('Disponível')}</th>
                      <th className="r">{tr('Mínimo')}</th>
                      <th>{tr('Status')}</th>
                      <th className="r">{tr('Ação')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {controlledProducts.map((p) => (
                      <tr key={p.id} className="trk-tbl-row">
                        <td>
                          <strong>{p.name}</strong>
                          <div className="trk-tbl-sub">{p.category}{p.sku ? ` · ${p.sku}` : ''}</div>
                        </td>
                        <td className="trk-tbl-sub">{TYPE_LABELS[p.item_type] || p.item_type}</td>
                        <td className="r mono">{p.stock} {p.unit}</td>
                        <td className="r mono">{p.reserved_stock} {p.unit}</td>
                        <td className="r mono"><strong>{p.available_stock} {p.unit}</strong></td>
                        <td className="r mono">{p.min_stock} {p.unit}</td>
                        <td>
                          <span className={`fin-status-dot tone-${(p.available_stock ?? 0) <= 0 ? 'alerta' : p.is_low_stock ? 'warn' : 'ok'}`}>
                            {(p.available_stock ?? 0) <= 0 ? tr('Sem estoque') : p.is_low_stock ? tr('Abaixo do mínimo') : tr('Normal')}
                          </span>
                        </td>
                        <td className="r">
                          <button
                            type="button"
                            className="btn"
                            style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                            onClick={() => {
                              setMovForm({ product_id: p.id, movement_type: 'in', quantity: '1', unit_cost: String(p.cost || ''), notes: '' });
                              setDrawer('movement');
                            }}
                          >
                            {tr('Ajustar')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3><Factory size={14} /> {tr('Produção possível (Compostos & Kits)')}</h3>
                <p>{tr('Calculado em tempo real sobre os insumos livres')}</p>
              </div>
            </div>
            {compositeProducts.length === 0 ? (
              <p className="cli-d-muted">{tr('Nenhum produto composto ou kit com ficha técnica cadastrado ainda.')}</p>
            ) : (
              <div className="trk-flat-list">
                {compositeProducts.map((p) => {
                  const cap = p.production_capacity;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className="fin-ops-row"
                      onClick={() => {
                        setSelectedProduct(p);
                        setDrawer('product_detail');
                      }}
                    >
                      <div>
                        <strong>{p.name}</strong>
                        <span>
                          {cap?.bottleneck
                            ? tr('Gargalo: {{nome}} ({{qtd}} {{unidade}})', { nome: cap.bottleneck.name, qtd: cap.bottleneck.available, unidade: cap.bottleneck.unit })
                            : tr('{{count}} componente(s) · custo {{custo}}', { count: p.components?.length || 0, custo: fmtMoney(p.cost) })}
                        </span>
                      </div>
                      <b className="mono">{cap ? (cap.unlimited ? tr('Ilimitado') : tr('{{n}} un.', { n: cap.producibleUnits })) : tr('Sem ficha')}</b>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================ */}
      {/* SUB-ABA 3: FORNECEDORES UNIFICADOS (ZERO DUPLICAÇÃO FINANCEIRO)  */}
      {/* ================================================================ */}
      {sub === 'fornecedores' && ov && (
        <section className="trk-panel">
          <div className="trk-panel-head trk-jr-toolbar">
            <div>
              <h3>{tr('Fornecedores integrados ao Financeiro')}</h3>
              <p>{tr('Base única compartilhada com o Financeiro — relacione múltiplos fornecedores ao mesmo produto ou insumo.')}</p>
            </div>
            <div className="trk-inline-actions">
              <button
                type="button"
                className="btn btn-quieto"
                onClick={() => openConsult(tr('Quais fornecedores possuem melhores condições comerciais registradas no catálogo?'))}
              >
                <Bot size={13} /> {tr('Comparar condições')}
              </button>
              <button
                type="button"
                className="btn btn-acao"
                onClick={() => {
                  setEditingSupId(null);
                  setSupForm({
                    name: '',
                    phone: '',
                    email: '',
                    contact_name: '',
                    category: 'Insumos',
                    payment_terms: '',
                    default_lead_time_days: '2',
                    min_order_value: '0',
                    authorized_auto_buy: false,
                    availability_note: '',
                    notes: '',
                  });
                  setDrawer('supplier_form');
                }}
              >
                <Plus size={14} /> {tr('Novo fornecedor')}
              </button>
            </div>
          </div>

          {suppliers.length === 0 ? (
            <div className="fin-empty-rich">
              <span className="fin-empty-ico"><Truck size={20} /></span>
              <h4>{tr('Nenhum fornecedor cadastrado')}</h4>
              <p>{tr('Cadastre seus fornecedores com preço de compra, prazo e condições para ativar a reposição inteligente.')}</p>
            </div>
          ) : (
            <div className="trk-table-wrap">
              <table className="trk-tbl">
                <thead>
                  <tr>
                    <th>{tr('Fornecedor')}</th>
                    <th>{tr('Contato')}</th>
                    <th>{tr('Condições & Prazo')}</th>
                    <th className="r">{tr('Itens')}</th>
                    <th className="r">{tr('Comprado')}</th>
                    <th>{tr('Compra auto')}</th>
                    <th className="r">{tr('Ação')}</th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((s) => (
                    <tr key={s.id} className="trk-tbl-row">
                      <td>
                        <strong>{s.name}</strong>
                        <div className="trk-tbl-sub">{s.category}{s.availability_note ? ` · ${s.availability_note}` : ''}</div>
                      </td>
                      <td className="mono" style={{ fontSize: 12.5 }}>
                        {s.phone}
                        {s.email && <div className="trk-tbl-sub">{s.email}</div>}
                      </td>
                      <td className="trk-tbl-sub">
                        {tr('Prazo {{dias}}d · Mín. {{valor}}', { dias: s.default_lead_time_days, valor: fmtMoney(s.min_order_value || 0) })}
                        {s.payment_terms && <div>{s.payment_terms}</div>}
                      </td>
                      <td className="r mono">{s.productsCount}</td>
                      <td className="r mono">{fmtMoney(s.totalPurchasedBrl || 0)}</td>
                      <td>
                        <span className={`fin-status-dot tone-${s.authorized_auto_buy ? 'ok' : 'muted'}`}>
                          {s.authorized_auto_buy ? tr('Autorizado') : tr('Manual')}
                        </span>
                      </td>
                      <td className="r">
                        <button
                          type="button"
                          className="btn btn-quieto"
                          onClick={() => {
                            setEditingSupId(s.id);
                            setSupForm({
                              name: s.name || '',
                              phone: s.phone || '',
                              email: s.email || '',
                              contact_name: s.contact_name || '',
                              category: s.category || 'Insumos',
                              payment_terms: s.payment_terms || '',
                              default_lead_time_days: String(s.default_lead_time_days ?? 2),
                              min_order_value: String(s.min_order_value ?? 0),
                              authorized_auto_buy: Boolean(s.authorized_auto_buy),
                              availability_note: s.availability_note || '',
                              notes: s.notes || '',
                            });
                            setDrawer('supplier_form');
                          }}
                        >
                          <Pencil size={13} /> {tr('Editar')}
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

      {/* ================================================================ */}
      {/* SUB-ABA 4: COMPRAS & REPOSIÇÃO INTELIGENTE + ROTINAS             */}
      {/* ================================================================ */}
      {sub === 'reposicao' && ov && (
        <div className="fin-main-grid">
          <section className="trk-panel">
            <div className="trk-panel-head trk-jr-toolbar">
              <div>
                <h3>{tr('Sugestões de reposição inteligente')}</h3>
                <p>
                  {tr('Considera saldo livre, mínimo, reservas pendentes, consumo dos últimos 14 dias, prazo de entrega e compras em andamento.')}
                </p>
              </div>
              <div className="trk-inline-actions">
                <button type="button" className="btn" onClick={() => setDrawer('automation')}>
                  <Settings size={14} /> {tr('Rotinas & Limites')}
                </button>
                <button
                  type="button"
                  className="btn btn-quieto"
                  onClick={() => openConsult(tr('O que preciso comprar amanhã e quais insumos vão acabar primeiro?'))}
                >
                  <Bot size={13} /> {tr('Perguntar à Consulta')}
                </button>
              </div>
            </div>

            {restock.bySupplier.length === 0 ? (
              <div className="fin-empty-rich">
                <span className="fin-empty-ico"><CheckCircle2 size={20} /></span>
                <h4>{tr('Estoque abastecido')}</h4>
                <p>{tr('Nenhum item ou insumo precisa de reposição neste momento com base nos mínimos e no consumo recente.')}</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {restock.bySupplier.map((grp: any) => (
                  <div key={grp.supplierId || 'none'} className="cat-restock-group">
                    <div className="cat-restock-head">
                      <div>
                        <strong>{grp.supplierName}</strong>
                        <span className="trk-tbl-sub">
                          {tr('{{count}} item(ns) · estimativa {{valor}}', { count: grp.items.length, valor: fmtMoney(grp.estimatedTotalBrl) })}
                        </span>
                      </div>
                      {grp.supplierId ? (
                        <button
                          type="button"
                          className="btn btn-acao"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              const r = await fetch('/api/catalog/v3/purchase-orders', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  supplier_id: grp.supplierId,
                                  items: grp.items.map((it: any) => ({
                                    product_id: it.productId,
                                    quantity: it.suggestedQty,
                                    unit: it.unit,
                                    unit_cost: it.unitCost,
                                  })),
                                  notes: 'Pedido agrupado pela reposição inteligente',
                                }),
                              });
                              const out = await r.json();
                              if (out.ok) {
                                await loadAll(true);
                                toast(tr('Pedido de compra criado para {{fornecedor}}.', { fornecedor: grp.supplierName }));
                              } else {
                                toast(out.error || tr('Erro ao gerar pedido de compra.'));
                              }
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          <ShoppingCart size={13} /> {tr('Gerar pedido de compra')}
                        </button>
                      ) : (
                        <span className="trk-tbl-sub">{tr('Vincule um fornecedor ao item para gerar OC')}</span>
                      )}
                    </div>

                    <div className="trk-table-wrap">
                      <table className="trk-tbl">
                        <thead>
                          <tr>
                            <th>{tr('Item')}</th>
                            <th className="r">{tr('Livre / Mín.')}</th>
                            <th className="r">{tr('Cobertura')}</th>
                            <th className="r">{tr('Sugerido')}</th>
                            <th className="r">{tr('Estimativa')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {grp.items.map((it: any) => (
                            <tr key={it.productId} className="trk-tbl-row">
                              <td>
                                <strong>{it.productName}</strong>
                                <div className="trk-tbl-sub">{it.reason}</div>
                              </td>
                              <td className="r mono">{it.available} / {it.minStock} {it.unit}</td>
                              <td className="r mono">{it.daysOfCover !== null ? `${it.daysOfCover}d` : tr('Sem histórico')}</td>
                              <td className="r mono"><strong>{it.suggestedQty} {it.unit}</strong></td>
                              <td className="r mono">{fmtMoney(it.estimatedTotalBrl)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>{tr('Pedidos de compra ({{n}})', { n: purchaseOrders.length })}</h3>
                <p>{tr('Envie ao fornecedor e dê entrada no estoque + Financeiro sem duplicar despesa.')}</p>
              </div>
            </div>
            {purchaseOrders.length === 0 ? (
              <p className="cli-d-muted">{tr('Nenhum pedido de compra gerado ainda.')}</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {purchaseOrders.map((po) => (
                  <div key={po.id} className="cat-po-card">
                    <div className="cat-po-top">
                      <div>
                        <strong>{po.supplier_name}</strong>
                        <span className="trk-tbl-sub">
                          {tr('#{{id}} · {{count}} item(ns) · {{data}}', { id: po.id.slice(-6), count: po.items.length, data: fmtDate(po.created_at) })}
                        </span>
                      </div>
                      <span
                        className={`fin-status-dot tone-${
                          po.status === 'received' ? 'ok' : po.status === 'canceled' ? 'alerta' : 'warn'
                        }`}
                      >
                        {po.status === 'draft' ? tr('Rascunho') : po.status === 'sent' ? tr('Enviado') : po.status === 'received' ? tr('Recebido') : tr('Cancelado')}
                      </span>
                    </div>
                    <div className="trk-tbl-sub">
                      {po.items.map((i: any) => `${i.quantity} ${i.unit} ${i.product_name}`).join(' · ')}
                    </div>
                    <div className="cat-po-foot">
                      <strong className="mono">{fmtMoney(po.total_amount)}</strong>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {['draft', 'approved'].includes(po.status) && (
                          <button
                            type="button"
                            className="btn"
                            style={{ minHeight: 28, padding: '2px 8px', fontSize: 12 }}
                            onClick={async () => {
                              const r = await fetch(`/api/catalog/v3/purchase-orders/${po.id}/send`, { method: 'POST' });
                              const out = await r.json();
                              await loadAll(false);
                              toast(out.sentViaWhatsApp ? tr('Pedido enviado ao fornecedor no WhatsApp!') : tr('Pedido marcado como enviado (WhatsApp desconectado).'));
                            }}
                          >
                            <Send size={12} /> {tr('Enviar')}
                          </button>
                        )}
                        {['draft', 'approved', 'sent'].includes(po.status) && (
                          <button
                            type="button"
                            className="btn btn-acao"
                            style={{ minHeight: 28, padding: '2px 8px', fontSize: 12 }}
                            onClick={async () => {
                              const r = await fetch(`/api/catalog/v3/purchase-orders/${po.id}/receive`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ markPaid: false }),
                              });
                              const out = await r.json();
                              if (out.ok) {
                                await loadAll(true);
                                toast(tr('Mercadoria recebida: estoque atualizado e obrigação lançada no Financeiro.'));
                              } else {
                                toast(out.error || tr('Erro ao receber pedido.'));
                              }
                            }}
                          >
                            <CheckCircle2 size={12} /> {tr('Receber')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================ */}
      {/* SUB-ABA 5: MOVIMENTAÇÕES DE ESTOQUE                              */}
      {/* ================================================================ */}
      {sub === 'movimentacoes' && ov && (
        <section className="trk-panel">
          <div className="trk-panel-head trk-jr-toolbar">
            <div className="cli-chips">
              {(
                [
                  ['all', tr('Todas')],
                  ['in', tr('Entradas')],
                  ['out', tr('Saídas')],
                  ['reserve', tr('Reservas')],
                  ['consume', tr('Consumo insumos')],
                  ['loss', tr('Perdas')],
                  ['return', tr('Devoluções')],
                ] as [string, string][]
              ).map(([k, lbl]) => (
                <button key={k} type="button" className={`cli-chip ${movFilter === k ? 'on' : ''}`} onClick={() => setMovFilter(k)}>
                  {lbl}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-acao"
              onClick={() => {
                setMovForm({ product_id: controlledProducts[0]?.id || '', movement_type: 'in', quantity: '1', unit_cost: '', notes: '' });
                setDrawer('movement');
              }}
            >
              <Plus size={14} /> {tr('Nova movimentação')}
            </button>
          </div>

          {filteredMovements.length === 0 ? (
            <p className="cli-d-muted">{tr('Nenhuma movimentação registrada neste recorte.')}</p>
          ) : (
            <div className="trk-table-wrap">
              <table className="trk-tbl">
                <thead>
                  <tr>
                    <th>{tr('Data')}</th>
                    <th>{tr('Item')}</th>
                    <th>{tr('Tipo')}</th>
                    <th className="r">{tr('Qtd.')}</th>
                    <th className="r">{tr('Saldo antes → depois')}</th>
                    <th>{tr('Observação')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMovements.map((m) => {
                    const meta = MOV_LABELS[m.movement_type] || { label: m.movement_type, tone: 'muted' as const };
                    return (
                      <tr key={m.id} className="trk-tbl-row">
                        <td className="mono" style={{ whiteSpace: 'nowrap' }}>{fmtDate(m.created_at)}</td>
                        <td><strong>{m.product_name}</strong></td>
                        <td><span className={`fin-status-dot tone-${meta.tone}`}>{meta.label}</span></td>
                        <td className="r mono">{m.quantity} {m.unit}</td>
                        <td className="r mono">{m.stock_before} → <strong>{m.stock_after}</strong></td>
                        <td className="trk-tbl-sub">{m.notes || m.reference_type}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ================================================================ */}
      {/* DRAWERS CONTEXTUAIS                                              */}
      {/* ================================================================ */}

      {/* Drawer 1: Cadastro / Edição Progressiva de Produto ou Serviço */}
      {drawer === 'product_form' && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label={tr('Cadastro de item')} onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">{tr('CATÁLOGO UNIVERSAL')}</span>
                <h3>{editingProductId ? tr('Editar item') : tr('Novo produto ou serviço')}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label={tr('Fechar')} onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>

            <form className="proposal-fields" onSubmit={handleSaveProduct}>
              {(() => {
                // Item do catálogo da empresa: nome, categoria e descrição vêm da Central.
                const v = editingProductId ? (ov?.products || []).find((p: any) => p.id === editingProductId) : null;
                if (!v?.catalogo_id) return null;
                return (
                  <div className="cat-da-empresa" role="note">
                    <strong>{tr('Item do catálogo da empresa')}</strong>
                    <span>
                      {tr('Nome, categoria e descrição mudam na Central.')} {Number(v.preco_proprio) === 1 ? tr('Esta unidade usa um preço próprio.') : tr('O preço é o da empresa; se a empresa liberar, dá para pôr o desta unidade.')}
                    </span>
                    {Number(v.preco_proprio) === 1 && (
                      <button
                        type="button"
                        className="btn btn-quieto"
                        onClick={async () => {
                          const r = await fetch(`/api/catalog/v3/products/${v.id}/preco-da-empresa`, { method: 'POST' });
                          const out = await r.json().catch(() => ({}));
                          if (!r.ok) return toast(out.error || tr('Não deu para voltar ao preço da empresa.'));
                          setProdForm((f) => ({ ...f, price: String(out.preco) }));
                          toast(tr('Voltou ao preço da empresa.'));
                          await loadAll(true);
                        }}
                      >
                        {tr('Voltar ao preço da empresa')}
                      </button>
                    )}
                  </div>
                );
              })()}
              <div className="sys-form-grid">
                <label>
                  {tr('Tipo do item')}
                  <select
                    value={prodForm.item_type}
                    onChange={(e) => {
                      const t = e.target.value;
                      setProdForm((f) => ({
                        ...f,
                        item_type: t,
                        track_stock: ['physical', 'raw_material'].includes(t),
                        unit: t === 'service' ? 'srv' : f.unit === 'srv' ? 'un' : f.unit,
                      }));
                    }}
                  >
                    <option value="physical">{tr('Produto físico')}</option>
                    <option value="service">{tr('Serviço (sem estoque)')}</option>
                    <option value="digital">{tr('Produto digital (sem estoque)')}</option>
                    <option value="raw_material">{tr('Matéria-prima / Insumo')}</option>
                    <option value="composite">{tr('Produto composto (com receita/ficha)')}</option>
                    <option value="kit">{tr('Kit / Combo')}</option>
                  </select>
                </label>

                <label>
                  {tr('Unidade de medida')}
                  <select value={prodForm.unit} onChange={(e) => setProdForm({ ...prodForm, unit: e.target.value })}>
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u.value} value={u.value}>{u.label}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label>
                {tr('Nome do item')}
                <input required disabled={daEmpresa} value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} placeholder={tr('Ex.: Saco de Esterco 20kg, Consultoria, Hambúrguer Artesanal...')} />
              </label>

              <div className="sys-form-grid">
                <label>
                  {tr('Categoria')}
                  <select disabled={daEmpresa} value={prodForm.category} onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })}>
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                    <option value="Geral">{tr('Geral')}</option>
                  </select>
                </label>
                <label>
                  {tr('Ou criar nova categoria agora')}
                  <input
                    disabled={daEmpresa}
                    value={prodForm.newCategoryInline}
                    onChange={(e) => setProdForm({ ...prodForm, newCategoryInline: e.target.value })}
                    placeholder={tr('Ex.: Adubos, Combos, Planos...')}
                  />
                </label>
              </div>

              <div className="sys-form-grid">
                <label>
                  {tr('Preço de venda (R$)')}
                  <input required type="number" min="0" step="0.01" className="mono" value={prodForm.price} onChange={(e) => setProdForm({ ...prodForm, price: e.target.value })} />
                </label>
                <label>
                  {tr('Custo unitário (R$)')} {isCompositeOrKit && prodForm.components.length > 0 ? tr('(calculado)') : ''}
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="mono"
                    disabled={isCompositeOrKit && prodForm.components.length > 0}
                    value={isCompositeOrKit && prodForm.components.length > 0 ? String(estimatedFormCost) : prodForm.cost}
                    onChange={(e) => setProdForm({ ...prodForm, cost: e.target.value })}
                  />
                </label>
              </div>

              <div className="cat-margin-preview">
                <span>{tr('Margem estimada:')}</span>
                <strong className="mono">
                  {estimatedMarginPct !== null
                    ? `${estimatedMarginPct}% (${fmtMoney(estimatedFormPrice - estimatedFormCost)})`
                    : tr('Informe o preço de venda')}
                </strong>
              </div>

              {/* Campos de estoque SOMENTE para físicos e insumos (nunca obriga serviços!) */}
              {!isServiceOrDigital && !isCompositeOrKit && (
                <>
                  <div className="sys-form-grid">
                    <label>
                      {tr('Estoque atual ({{unidade}})', { unidade: prodForm.unit })}
                      <input type="number" step="0.01" className="mono" value={prodForm.stock} onChange={(e) => setProdForm({ ...prodForm, stock: e.target.value })} />
                    </label>
                    <label>
                      {tr('Estoque mínimo para alerta')}
                      <input type="number" min="0" step="0.01" className="mono" value={prodForm.min_stock} onChange={(e) => setProdForm({ ...prodForm, min_stock: e.target.value })} />
                    </label>
                  </div>
                  <div className="sys-form-grid">
                    <label>
                      {tr('Fornecedor principal')}
                      <select value={prodForm.supplier_id} onChange={(e) => setProdForm({ ...prodForm, supplier_id: e.target.value })}>
                        <option value="">{tr('Opcional')}</option>
                        {suppliers.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {tr('Prazo de reposição (dias)')}
                      <input type="number" min="0" className="mono" value={prodForm.lead_time_days} onChange={(e) => setProdForm({ ...prodForm, lead_time_days: e.target.value })} />
                    </label>
                  </div>
                </>
              )}

              {/* Editor de Composição / Ficha Técnica para Compostos e Kits */}
              {isCompositeOrKit && (
                <div className="cat-comp-box">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h4 className="fin-subhead" style={{ margin: 0 }}><Layers size={12} /> {tr('Composição / Ficha técnica')}</h4>
                    <button
                      type="button"
                      className="btn btn-quieto"
                      onClick={() =>
                        setProdForm((f) => ({
                          ...f,
                          components: [
                            ...f.components,
                            { component_product_id: products.find((p) => p.id !== editingProductId)?.id || '', quantity: '1', unit: 'un', waste_pct: '0' },
                          ],
                        }))
                      }
                    >
                      <Plus size={12} /> {tr('Insumo')}
                    </button>
                  </div>
                  {prodForm.components.length === 0 ? (
                    <p className="cli-d-muted" style={{ margin: 0 }}>
                      {tr('Adicione os insumos ou itens que formam este produto (suporta conversão kg↔g, l↔ml, m↔cm).')}
                    </p>
                  ) : (
                    prodForm.components.map((line, idx) => (
                      <div key={idx} className="cat-comp-row">
                        <select
                          value={line.component_product_id}
                          onChange={(e) => {
                            const cid = e.target.value;
                            const comp = products.find((p) => p.id === cid);
                            setProdForm((f) => ({
                              ...f,
                              components: f.components.map((c, i) => (i === idx ? { ...c, component_product_id: cid, unit: comp?.unit || c.unit } : c)),
                            }));
                          }}
                        >
                          <option value="">{tr('Insumo...')}</option>
                          {products
                            .filter((p) => p.id !== editingProductId)
                            .map((p) => (
                              <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>
                            ))}
                        </select>
                        <input
                          type="number"
                          step="0.001"
                          min="0.001"
                          className="mono"
                          placeholder={tr('Qtd')}
                          value={line.quantity}
                          onChange={(e) =>
                            setProdForm((f) => ({
                              ...f,
                              components: f.components.map((c, i) => (i === idx ? { ...c, quantity: e.target.value } : c)),
                            }))
                          }
                        />
                        <select
                          value={line.unit}
                          onChange={(e) =>
                            setProdForm((f) => ({
                              ...f,
                              components: f.components.map((c, i) => (i === idx ? { ...c, unit: e.target.value } : c)),
                            }))
                          }
                        >
                          {UNIT_OPTIONS.map((u) => <option key={u.value} value={u.value}>{u.value}</option>)}
                        </select>
                        <button
                          type="button"
                          className="lead-btn"
                          aria-label={tr('Remover componente')}
                          onClick={() => setProdForm((f) => ({ ...f, components: f.components.filter((_, i) => i !== idx) }))}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {editingProductId && <QuandoVendido productId={editingProductId} />}

              <label>
                {tr('Descrição comercial (usada pelos agentes no WhatsApp)')}
                <textarea rows={2} disabled={daEmpresa} value={prodForm.description} onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })} placeholder={tr('Para qual perfil de cliente este item encaixa...')} />
              </label>

              <button type="button" className="btn btn-quieto" onClick={() => setShowAdvancedForm((v) => !v)}>
                {showAdvancedForm ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                {showAdvancedForm ? tr('Ocultar opções avançadas') : tr('Opções avançadas (SKU, código de barras, imagem, variações)')}
              </button>

              {showAdvancedForm && (
                <>
                  <div className="sys-form-grid">
                    <label>
                      {tr('SKU')}
                      <input className="mono" value={prodForm.sku} onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })} placeholder={tr('Ex.: EST-20KG')} />
                    </label>
                    <label>
                      {tr('Código de barras (EAN)')}
                      <input className="mono" value={prodForm.barcode} onChange={(e) => setProdForm({ ...prodForm, barcode: e.target.value })} placeholder="789..." />
                    </label>
                  </div>
                  <div className="sys-form-grid">
                    <label>
                      {tr('URL da imagem (opcional)')}
                      <input value={prodForm.image_url} onChange={(e) => setProdForm({ ...prodForm, image_url: e.target.value })} placeholder="https://..." />
                    </label>
                    <label>
                      {tr('Disponibilidade')}
                      <select value={prodForm.availability} onChange={(e) => setProdForm({ ...prodForm, availability: e.target.value })}>
                        <option value="available">{tr('Disponível')}</option>
                        <option value="on_demand">{tr('Sob encomenda')}</option>
                        <option value="out_of_stock">{tr('Esgotado')}</option>
                        <option value="paused">{tr('Pausado')}</option>
                      </select>
                    </label>
                  </div>
                  <div className="cat-comp-box">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <h4 className="fin-subhead" style={{ margin: 0 }}>{tr('Variações (tamanho, sabor, plano, volume...)')}</h4>
                      <button
                        type="button"
                        className="btn btn-quieto"
                        onClick={() =>
                          setProdForm((f) => ({
                            ...f,
                            variants: [...f.variants, { name: '', sku: '', price: f.price, cost: f.cost, stock: '0' }],
                          }))
                        }
                      >
                        <Plus size={12} /> {tr('Variação')}
                      </button>
                    </div>
                    {prodForm.variants.map((v, idx) => (
                      <div key={idx} className="cat-comp-row">
                        <input
                          placeholder={tr('Nome (ex: 50kg / G)')}
                          value={v.name}
                          onChange={(e) => setProdForm((f) => ({ ...f, variants: f.variants.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)) }))}
                        />
                        <input
                          type="number"
                          step="0.01"
                          className="mono"
                          placeholder={tr('Preço')}
                          value={v.price}
                          onChange={(e) => setProdForm((f) => ({ ...f, variants: f.variants.map((x, i) => (i === idx ? { ...x, price: e.target.value } : x)) }))}
                        />
                        <input
                          placeholder={tr('SKU')}
                          className="mono"
                          value={v.sku}
                          onChange={(e) => setProdForm((f) => ({ ...f, variants: f.variants.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)) }))}
                        />
                        <button
                          type="button"
                          className="lead-btn"
                          onClick={() => setProdForm((f) => ({ ...f, variants: f.variants.filter((_, i) => i !== idx) }))}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setDrawer(null)}>{tr('Cancelar')}</button>
                <button type="submit" className="btn btn-acao" disabled={busy}>
                  {busy ? tr('Salvando...') : editingProductId ? tr('Salvar alterações') : tr('Criar item')}
                </button>
              </div>
            </form>
          </section>
        </aside>
      )}

      {/* Drawer 2: Detalhes do Produto (Composição, Capacidade, Múltiplos Fornecedores) */}
      {drawer === 'product_detail' && selectedProduct && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label={tr('Detalhes do item')} onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">{TYPE_LABELS[selectedProduct.item_type]} · {selectedProduct.category}</span>
                <h3>{selectedProduct.name}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label={tr('Fechar')} onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>

            <div className="proposal-fields">
              <ul className="trk-cov-list">
                <li><span>{tr('Preço de venda')}</span><strong className="mono">{fmtMoney(selectedProduct.price)} / {selectedProduct.unit}</strong></li>
                <li><span>{tr('Custo unitário')}</span><strong className="mono">{fmtMoney(selectedProduct.cost)}</strong></li>
                <li><span>{tr('Margem estimada')}</span><strong className="mono">{selectedProduct.marginPct !== null ? `${selectedProduct.marginPct}% (${fmtMoney(selectedProduct.marginBrl)})` : '—'}</strong></li>
                {selectedProduct.track_stock === 1 && (
                  <>
                    <li><span>{tr('Saldo em estoque')}</span><strong className="mono">{tr('{{qtd}} {{unidade}} (reservado {{reservado}})', { qtd: selectedProduct.stock, unidade: selectedProduct.unit, reservado: selectedProduct.reserved_stock })}</strong></li>
                    <li><span>{tr('Disponível líquido')}</span><strong className="mono">{tr('{{qtd}} {{unidade}} · mín. {{min}}', { qtd: selectedProduct.available_stock, unidade: selectedProduct.unit, min: selectedProduct.min_stock })}</strong></li>
                  </>
                )}
                {selectedProduct.production_capacity && (
                  <li>
                    <span>{tr('Capacidade de produção agora')}</span>
                    <strong className="mono">
                      {selectedProduct.production_capacity.unlimited
                        ? tr('Ilimitada')
                        : tr('{{n}} un.', { n: selectedProduct.production_capacity.producibleUnits })}
                    </strong>
                  </li>
                )}
              </ul>

              {selectedProduct.components?.length > 0 && (
                <>
                  <h4 className="fin-subhead">{tr('Ficha técnica / Composição')}</h4>
                  <ul className="trk-cov-list">
                    {selectedProduct.components.map((c: any) => (
                      <li key={c.id}>
                        <span>{c.component_name} ({c.quantity} {c.unit})</span>
                        <strong className="mono">{tr('{{valor}} · livre {{qtd}} {{unidade}}', { valor: fmtMoney(c.line_cost), qtd: c.component_available, unidade: c.component_unit })}</strong>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h4 className="fin-subhead" style={{ margin: 0 }}>{tr('Fornecedores vinculados ({{n}})', { n: selectedProduct.suppliers?.length || 0 })}</h4>
                <button
                  type="button"
                  className="btn btn-quieto"
                  onClick={() => {
                    setLinkSupForm({
                      supplier_id: suppliers[0]?.id || '',
                      purchase_price: String(selectedProduct.cost || ''),
                      min_order_qty: '1',
                      lead_time_days: String(selectedProduct.lead_time_days || 2),
                      commercial_terms: '',
                      availability_status: 'available',
                      is_preferred: (selectedProduct.suppliers?.length || 0) === 0,
                    });
                    setDrawer('link_supplier');
                  }}
                >
                  <Plus size={12} /> {tr('Vincular fornecedor')}
                </button>
              </div>
              {(selectedProduct.suppliers || []).length === 0 ? (
                <p className="cli-d-muted">{tr('Nenhum fornecedor vinculado com tabela de compra.')}</p>
              ) : (
                <ul className="trk-cov-list">
                  {selectedProduct.suppliers.map((ps: any) => (
                    <li key={ps.id}>
                      <span>
                        {ps.supplier_name} {ps.is_preferred ? tr('(Preferido)') : ''} · {tr('prazo {{dias}}d · mín. {{qtd}}', { dias: ps.lead_time_days, qtd: ps.min_order_qty })}
                      </span>
                      <strong className="mono">{fmtMoney(ps.purchase_price)}</strong>
                    </li>
                  ))}
                </ul>
              )}

              <div className="proposal-drawer-actions">
                <button type="button" className="btn btn-acao" onClick={() => openProductDrawer(selectedProduct)}>
                  <Pencil size={13} /> {tr('Editar item')}
                </button>
                <button
                  type="button"
                  className="btn btn-quieto"
                  onClick={async () => {
                    await fetch(`/api/products/${selectedProduct.id}`, { method: 'DELETE' });
                    setDrawer(null);
                    setSelectedProduct(null);
                    await loadAll(true);
                    toast(tr('Item removido do catálogo.'));
                  }}
                >
                  <Trash2 size={13} /> {tr('Remover')}
                </button>
              </div>
            </div>
          </section>
        </aside>
      )}

      {/* Drawer 3: Categorias Livres do Usuário */}
      {drawer === 'categories' && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label={tr('Gerenciar categorias')} onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">{tr('CATÁLOGO PERSONALIZÁVEL')}</span>
                <h3>{tr('Suas categorias')}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label={tr('Fechar')} onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="proposal-fields">
              <form
                style={{ display: 'flex', gap: 8 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newCatName.trim()) return;
                  const r = await fetch('/api/catalog/v3/categories', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: newCatName.trim(), description: newCatDesc.trim() }),
                  });
                  const out = await r.json();
                  if (out.ok) {
                    setNewCatName('');
                    setNewCatDesc('');
                    await loadAll(false);
                    toast(tr('Categoria criada.'));
                  } else {
                    toast(out.error || tr('Erro ao criar categoria.'));
                  }
                }}
              >
                <input
                  className="input"
                  style={{ flex: 1 }}
                  placeholder={tr('Nova categoria (qualquer segmento...)')}
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                />
                <button type="submit" className="btn btn-acao"><Plus size={14} /> {tr('Criar')}</button>
              </form>

              <div className="trk-flat-list">
                {categories.map((c) => (
                  <div key={c.id} className="trk-flat-item">
                    <div className="trk-flat-main">
                      <strong>{c.name}</strong>
                      <span>{tr('{{count}} item(ns)', { count: c.itemsCount })}</span>
                    </div>
                    <button
                      type="button"
                      className="lead-btn"
                      title={tr('Remover categoria vazia')}
                      onClick={async () => {
                        const r = await fetch(`/api/catalog/v3/categories/${c.id}`, { method: 'DELETE' });
                        const out = await r.json();
                        if (!r.ok) {
                          toast(out.error || tr('Não foi possível remover.'));
                        } else {
                          await loadAll(false);
                          toast(tr('Categoria removida.'));
                        }
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </aside>
      )}

      {/* Drawer 4: Movimentação Manual de Estoque */}
      {drawer === 'movement' && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label={tr('Movimentar estoque')} onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">{tr('ESTOQUE')}</span>
                <h3>{tr('Registrar movimentação')}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label={tr('Fechar')} onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>
            <form
              className="proposal-fields"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!movForm.product_id) return;
                const r = await fetch('/api/catalog/v3/movements', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    product_id: movForm.product_id,
                    movement_type: movForm.movement_type,
                    quantity: Number(movForm.quantity || 0),
                    unit_cost: movForm.unit_cost !== '' ? Number(movForm.unit_cost) : undefined,
                    notes: movForm.notes,
                  }),
                });
                const out = await r.json();
                if (!r.ok || !out.ok) {
                  toast(out.error || tr('Erro ao movimentar estoque.'));
                  return;
                }
                setDrawer(null);
                await loadAll(true);
                toast(tr('Movimentação de estoque registrada.'));
              }}
            >
              <label>
                {tr('Item')}
                <select required value={movForm.product_id} onChange={(e) => setMovForm({ ...movForm, product_id: e.target.value })}>
                  <option value="">{tr('Selecione...')}</option>
                  {controlledProducts.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} ({tr('livre {{qtd}} {{unidade}}', { qtd: p.available_stock, unidade: p.unit })})</option>
                  ))}
                </select>
              </label>
              <div className="sys-form-grid">
                <label>
                  {tr('Operação')}
                  <select value={movForm.movement_type} onChange={(e) => setMovForm({ ...movForm, movement_type: e.target.value })}>
                    <option value="in">{tr('Entrada (compra / reposição)')}</option>
                    <option value="out">{tr('Saída manual')}</option>
                    <option value="adjust">{tr('Ajuste (definir saldo exato)')}</option>
                    <option value="loss">{tr('Perda / Avaria / Vencimento')}</option>
                    <option value="return">{tr('Devolução ao estoque')}</option>
                  </select>
                </label>
                <label>
                  {movForm.movement_type === 'adjust' ? tr('Novo saldo absoluto') : tr('Quantidade')}
                  <input required type="number" step="0.01" min={movForm.movement_type === 'adjust' ? '0' : '0.01'} className="mono" value={movForm.quantity} onChange={(e) => setMovForm({ ...movForm, quantity: e.target.value })} />
                </label>
              </div>
              <label>
                {tr('Observação')}
                <input value={movForm.notes} onChange={(e) => setMovForm({ ...movForm, notes: e.target.value })} placeholder={tr('Motivo, nota fiscal ou conferência...')} />
              </label>
              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setDrawer(null)}>{tr('Cancelar')}</button>
                <button type="submit" className="btn btn-acao">{tr('Confirmar movimentação')}</button>
              </div>
            </form>
          </section>
        </aside>
      )}

      {/* Drawer 5: Fornecedor (Criar / Editar) */}
      {drawer === 'supplier_form' && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label={tr('Fornecedor')} onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">{tr('FORNECEDORES UNIFICADOS')}</span>
                <h3>{editingSupId ? tr('Editar fornecedor') : tr('Novo fornecedor')}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label={tr('Fechar')} onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>
            <form
              className="proposal-fields"
              onSubmit={async (e) => {
                e.preventDefault();
                const url = editingSupId ? `/api/catalog/v3/suppliers/${editingSupId}` : '/api/catalog/v3/suppliers';
                const method = editingSupId ? 'PATCH' : 'POST';
                const r = await fetch(url, {
                  method,
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    ...supForm,
                    default_lead_time_days: Number(supForm.default_lead_time_days || 2),
                    min_order_value: Number(supForm.min_order_value || 0),
                  }),
                });
                const out = await r.json();
                if (!r.ok || !out.ok) {
                  toast(out.error || tr('Erro ao salvar fornecedor.'));
                  return;
                }
                setDrawer(null);
                await loadAll(true);
                toast(tr('Fornecedor salvo.'));
              }}
            >
              <label>
                {tr('Nome / Razão social')}
                <input required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} />
              </label>
              <div className="sys-form-grid">
                <label>
                  {tr('WhatsApp / Telefone')}
                  <input required className="mono" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} placeholder="5511999990000" />
                </label>
                <label>
                  {tr('E-mail')}
                  <input type="email" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} />
                </label>
              </div>
              <div className="sys-form-grid">
                <label>
                  {tr('Prazo de entrega padrão (dias)')}
                  <input type="number" min="0" className="mono" value={supForm.default_lead_time_days} onChange={(e) => setSupForm({ ...supForm, default_lead_time_days: e.target.value })} />
                </label>
                <label>
                  {tr('Pedido mínimo (R$)')}
                  <input type="number" min="0" step="0.01" className="mono" value={supForm.min_order_value} onChange={(e) => setSupForm({ ...supForm, min_order_value: e.target.value })} />
                </label>
              </div>
              <label>
                {tr('Condições comerciais')}
                <input value={supForm.payment_terms} onChange={(e) => setSupForm({ ...supForm, payment_terms: e.target.value })} placeholder={tr('Ex.: Pix à vista 5% desc. ou 28 dias boleto')} />
              </label>
              <label className="trk-check-row">
                <input type="checkbox" checked={supForm.authorized_auto_buy} onChange={(e) => setSupForm({ ...supForm, authorized_auto_buy: e.target.checked })} />
                {tr('Autorizado para envio automático de reposição (dentro do limite configurado)')}
              </label>
              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setDrawer(null)}>{tr('Cancelar')}</button>
                <button type="submit" className="btn btn-acao">{tr('Salvar fornecedor')}</button>
              </div>
            </form>
          </section>
        </aside>
      )}

      {/* Drawer 6: Vincular Fornecedor ao Produto */}
      {drawer === 'link_supplier' && selectedProduct && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label={tr('Vincular fornecedor')} onClick={() => setDrawer('product_detail')}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">{selectedProduct.name}</span>
                <h3>{tr('Vincular fornecedor e preço de compra')}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label={tr('Fechar')} onClick={() => setDrawer('product_detail')}>
                <X size={16} />
              </button>
            </div>
            <form
              className="proposal-fields"
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await fetch(`/api/catalog/v3/products/${selectedProduct.id}/suppliers`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    ...linkSupForm,
                    purchase_price: Number(linkSupForm.purchase_price || 0),
                    min_order_qty: Number(linkSupForm.min_order_qty || 1),
                    lead_time_days: Number(linkSupForm.lead_time_days || 2),
                  }),
                });
                const out = await r.json();
                if (out.ok) {
                  setSelectedProduct(out.product);
                  setDrawer('product_detail');
                  await loadAll(false);
                  toast(tr('Fornecedor vinculado ao item.'));
                }
              }}
            >
              <label>
                {tr('Fornecedor')}
                <select required value={linkSupForm.supplier_id} onChange={(e) => setLinkSupForm({ ...linkSupForm, supplier_id: e.target.value })}>
                  <option value="">{tr('Selecione...')}</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <div className="sys-form-grid">
                <label>
                  {tr('Preço de compra (R$/{{unidade}})', { unidade: selectedProduct.unit })}
                  <input required type="number" min="0" step="0.01" className="mono" value={linkSupForm.purchase_price} onChange={(e) => setLinkSupForm({ ...linkSupForm, purchase_price: e.target.value })} />
                </label>
                <label>
                  {tr('Qtd. mínima de compra')}
                  <input type="number" min="0.01" step="0.01" className="mono" value={linkSupForm.min_order_qty} onChange={(e) => setLinkSupForm({ ...linkSupForm, min_order_qty: e.target.value })} />
                </label>
              </div>
              <div className="sys-form-grid">
                <label>
                  {tr('Prazo de entrega (dias)')}
                  <input type="number" min="0" className="mono" value={linkSupForm.lead_time_days} onChange={(e) => setLinkSupForm({ ...linkSupForm, lead_time_days: e.target.value })} />
                </label>
                <label>
                  {tr('Disponibilidade informada')}
                  <select value={linkSupForm.availability_status} onChange={(e) => setLinkSupForm({ ...linkSupForm, availability_status: e.target.value })}>
                    <option value="available">{tr('Disponível')}</option>
                    <option value="limited">{tr('Limitado')}</option>
                    <option value="unavailable">{tr('Indisponível')}</option>
                  </select>
                </label>
              </div>
              <label>
                {tr('Condição comercial')}
                <input value={linkSupForm.commercial_terms} onChange={(e) => setLinkSupForm({ ...linkSupForm, commercial_terms: e.target.value })} placeholder={tr('Ex.: Frete grátis acima de R$ 500')} />
              </label>
              <label className="trk-check-row">
                <input type="checkbox" checked={linkSupForm.is_preferred} onChange={(e) => setLinkSupForm({ ...linkSupForm, is_preferred: e.target.checked })} />
                {tr('Definir como fornecedor preferido deste item')}
              </label>
              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setDrawer('product_detail')}>{tr('Voltar')}</button>
                <button type="submit" className="btn btn-acao">{tr('Salvar vínculo')}</button>
              </div>
            </form>
          </section>
        </aside>
      )}

      {/* Drawer 7: Rotinas Automáticas & Limites Operacionais */}
      {drawer === 'automation' && autoForm && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label={tr('Rotinas de reposição')} onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">{tr('AUTOMAÇÃO OPERACIONAL')}</span>
                <h3>{tr('Rotinas diárias e limites de compra')}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label={tr('Fechar')} onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="proposal-fields">
              <label className="trk-check-row">
                <input type="checkbox" checked={Boolean(autoForm.dailyReportEnabled)} onChange={(e) => setAutoForm({ ...autoForm, dailyReportEnabled: e.target.checked })} />
                {tr('Enviar relatório diário de vendas e insumos consumidos')}
              </label>
              <div className="sys-form-grid">
                <label>
                  {tr('Horário do relatório')}
                  <input type="time" className="mono" value={autoForm.dailyReportTime} onChange={(e) => setAutoForm({ ...autoForm, dailyReportTime: e.target.value })} />
                </label>
                <label>
                  {tr('WhatsApp de destino')}
                  <input className="mono" value={autoForm.reportPhone} onChange={(e) => setAutoForm({ ...autoForm, reportPhone: e.target.value })} placeholder="5511999990000" />
                </label>
              </div>

              <h4 className="fin-subhead">{tr('Reposição automática com travas')}</h4>
              <label className="trk-check-row">
                <input type="checkbox" checked={Boolean(autoForm.autoRestockEnabled)} onChange={(e) => setAutoForm({ ...autoForm, autoRestockEnabled: e.target.checked })} />
                {tr('Ativar rotina automática de reposição')}
              </label>
              <div className="sys-form-grid">
                <label>
                  {tr('Modo de operação')}
                  <select value={autoForm.autoRestockMode} onChange={(e) => setAutoForm({ ...autoForm, autoRestockMode: e.target.value })}>
                    <option value="suggest_only">{tr('Apenas sugerir')}</option>
                    <option value="draft_po">{tr('Gerar pedidos de compra em rascunho')}</option>
                    <option value="auto_send">{tr('Enviar a fornecedores autorizados')}</option>
                  </select>
                </label>
                <label>
                  {tr('Limite financeiro por pedido (R$)')}
                  <input type="number" min="0" step="10" className="mono" value={autoForm.autoRestockMaxValueBrl} onChange={(e) => setAutoForm({ ...autoForm, autoRestockMaxValueBrl: Number(e.target.value) })} />
                </label>
              </div>

              <div className="proposal-drawer-actions">
                <button
                  type="button"
                  className="btn btn-acao"
                  onClick={async () => {
                    await handleSaveSettings(autoForm, tr('Rotinas operacionais salvas.'));
                  }}
                >
                  {tr('Salvar regras')}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    const r = await fetch('/api/catalog/v3/routines/run', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ sendReport: false, executeAutoRestock: true }),
                    });
                    const out = await r.json();
                    if (out.ok) {
                      await loadAll(true);
                      toast(out.summary);
                    }
                  }}
                >
                  <RefreshCw size={13} /> {tr('Executar agora')}
                </button>
              </div>

              {automationRuns.length > 0 && (
                <>
                  <h4 className="fin-subhead">{tr('Execuções recentes')}</h4>
                  <div className="trk-flat-list">
                    {automationRuns.slice(0, 6).map((r) => (
                      <div key={r.id} className="trk-flat-item">
                        <div className="trk-flat-main">
                          <strong>{r.summary}</strong>
                          <span>{r.kind}</span>
                        </div>
                        <span className="mono" style={{ fontSize: 11, color: 'var(--tinta-3)' }}>{fmtDate(r.created_at)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </section>
        </aside>
      )}

      {/* Drawer 8: Relatório Operacional do Dia */}
      {drawer === 'daily_report' && dailyReport && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label={tr('Relatório do dia')} onClick={() => setDrawer(null)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">{tr('CONSOLIDAÇÃO DIÁRIA')} · {dailyReport.date}</span>
                <h3>{tr('Vendas & consumo de insumos hoje')}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label={tr('Fechar')} onClick={() => setDrawer(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="proposal-fields">
              <ul className="trk-cov-list">
                <li><span>{tr('Vendido hoje')}</span><strong className="mono">{fmtMoney(dailyReport.totalRevenueBrl)}</strong></li>
                <li><span>{tr('Custo dos pedidos hoje')}</span><strong className="mono">{fmtMoney(dailyReport.totalOrdersCostBrl)}</strong></li>
                <li><span>{tr('Itens críticos p/ reposição')}</span><strong className="mono">{dailyReport.criticalRestockCount}</strong></li>
              </ul>

              <h4 className="fin-subhead">{tr('Produtos vendidos hoje')}</h4>
              {dailyReport.soldProducts.length === 0 ? (
                <p className="cli-d-muted">{tr('Nenhum pedido registrado hoje.')}</p>
              ) : (
                <ul className="trk-cov-list">
                  {dailyReport.soldProducts.map((p: any, i: number) => (
                    <li key={i}>
                      <span>{p.item_name} ({tr('{{n}} un.', { n: p.qty })})</span>
                      <strong className="mono">{fmtMoney(p.revenue)}</strong>
                    </li>
                  ))}
                </ul>
              )}

              <h4 className="fin-subhead">{tr('Insumos / estoque consumidos hoje')}</h4>
              {dailyReport.consumedItems.length === 0 ? (
                <p className="cli-d-muted">{tr('Nenhum consumo registrado hoje.')}</p>
              ) : (
                <ul className="trk-cov-list">
                  {dailyReport.consumedItems.map((c: any, i: number) => (
                    <li key={i}>
                      <span>{c.product_name}</span>
                      <strong className="mono">{c.qty} {c.unit}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </aside>
      )}
    </div>
  );
}
