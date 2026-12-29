import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Layers, Radar, Sparkles } from 'lucide-react';
import type { ApiCatalogItem, NichePlaybook } from '../types';
import { tr } from '../i18n';

type Props = {
  playbooks: NichePlaybook[];
  catalog: ApiCatalogItem[];
  onOpenModule: (moduleId: string) => void;
  onFocusNicheApis: (nicheId: string) => void;
};

const MODULE_TAB: Record<string, string> = {
  tracking: 'tracking',
  customers: 'customers',
  kanban: 'kanban',
  inbox: 'inbox',
  catalog: 'catalog',
  meetings: 'meetings',
  cash: 'cash',
  workflow: 'workflow',
  agents: 'agents',
};

/** Os playbooks vêm do servidor em português (lista fixa): traduz só os textos de tela; ids ficam iguais. */
function traduzirPlaybook(p: NichePlaybook): NichePlaybook {
  return {
    ...p,
    name: tr(p.name),
    promise: tr(p.promise),
    tracking: p.tracking.map((t) => tr(t)),
    stages: p.stages.map((t) => tr(t)),
    kpis: p.kpis.map((t) => tr(t)),
    enrichment: p.enrichment.map((t) => tr(t)),
    moduleDetails: p.moduleDetails?.map((m) => ({ ...m, label: tr(m.label), blurb: tr(m.blurb) })),
  };
}

export function NicheCrmHub({ playbooks: brutos, catalog, onOpenModule, onFocusNicheApis }: Props) {
  const playbooks = useMemo(() => brutos.map(traduzirPlaybook), [brutos]);
  const [activeId, setActiveId] = useState(playbooks[0]?.id || 'loja');
  const active = useMemo(
    () => playbooks.find((p) => p.id === activeId) || playbooks[0],
    [playbooks, activeId]
  );

  const nicheApis = useMemo(() => {
    if (!active) return [];
    const set = new Set(active.apis);
    return catalog.filter((c) => set.has(c.id) || (c.niches || []).includes(active.id));
  }, [active, catalog]);

  if (!active) {
    return (
      <section className="folha">
        <p style={{ color: 'var(--tinta-2)' }}>{tr('Nenhum playbook de nicho carregado.')}</p>
      </section>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section className="folha" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="folha-titulo">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={16} /> {tr('Mapa CRM por nicho')}
          </span>
          <span className="selo selo-ok">{tr('{{count}} nichos', { count: playbooks.length })}</span>
        </div>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--tinta-2)', maxWidth: 720 }}>
          {tr('Aqui cada nicho mostra o encaixe completo: de onde o lead vem, quais módulos do CRM entram, quais APIs enriquecem a ficha e quais KPIs importam. WhatsApp é um canal — o CRM é o sistema.')}
        </p>
        <div className="chip-bar" role="tablist" aria-label={tr('Escolher nicho')}>
          {playbooks.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`chip ${p.id === active.id ? 'active' : ''}`}
              onClick={() => setActiveId(p.id)}
            >
              {p.name}
            </button>
          ))}
        </div>
      </section>

      <section
        className="folha"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div className="bento-sub">{tr('Playbook')}</div>
            <h2 style={{ margin: '4px 0 6px', fontSize: 22, letterSpacing: '-0.03em' }}>{active.name}</h2>
            <p style={{ margin: 0, color: 'var(--tinta-2)', fontSize: 14, maxWidth: 640 }}>{active.promise}</p>
          </div>
          <button className="btn btn-acao" type="button" onClick={() => onFocusNicheApis(active.id)}>
            <Layers size={15} /> {tr('Ver APIs deste nicho')}
          </button>
        </div>

        <div className="grade-2" style={{ gap: 12 }}>
          <div className="folha" style={{ margin: 0, background: 'var(--superficie-2, transparent)' }}>
            <div className="folha-titulo">
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Radar size={15} /> {tr('Rastreamento (aquisição)')}
              </span>
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {active.tracking.map((t) => (
                <li key={t} style={{ fontSize: 13.5, color: 'var(--tinta-2)' }}>
                  {t}
                </li>
              ))}
            </ul>
            <button
              className="btn"
              type="button"
              style={{ marginTop: 12 }}
              onClick={() => onOpenModule('tracking')}
            >
              {tr('Abrir Rastreamento')} <ArrowUpRight size={14} />
            </button>
          </div>

          <div className="folha" style={{ margin: 0, background: 'var(--superficie-2, transparent)' }}>
            <div className="folha-titulo">{tr('Funil deste nicho')}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {active.stages.map((s, i) => (
                <span key={s} className="selo" style={{ fontSize: 12 }}>
                  {i + 1}. {s}
                </span>
              ))}
            </div>
            <button className="btn" type="button" style={{ marginTop: 12 }} onClick={() => onOpenModule('kanban')}>
              {tr('Abrir Funil')} <ArrowUpRight size={14} />
            </button>
          </div>
        </div>

        <div>
          <div className="folha-titulo" style={{ marginBottom: 8 }}>
            {tr('Módulos que entram neste nicho')}
          </div>
          <div className="chip-bar">
            {(active.moduleDetails || []).map((m) => (
              <button
                key={m.id}
                type="button"
                className="chip"
                onClick={() => onOpenModule(MODULE_TAB[m.id] || 'dashboard')}
                title={m.blurb}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="folha-titulo" style={{ marginBottom: 8 }}>
            {tr('KPIs que importam')}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {active.kpis.map((k) => (
              <span key={k} className="selo selo-info">
                {k}
              </span>
            ))}
          </div>
        </div>

        <div>
          <div className="folha-titulo" style={{ marginBottom: 8 }}>
            {tr('O que a ficha do cliente ganha (enriquecimento)')}
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {active.enrichment.map((e) => (
              <li key={e} style={{ fontSize: 13.5, color: 'var(--tinta-2)' }}>
                {e}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <div className="folha-titulo" style={{ marginBottom: 10 }}>
            {tr('APIs deste nicho ({{n}})', { n: nicheApis.length })}
          </div>
          <div className="api-grade">
            {nicheApis.map((api) => (
              <article key={api.id} className="api-card" style={{ minHeight: 0 }}>
                <strong style={{ fontSize: 14 }}>{tr(api.name)}</strong>
                <p style={{ fontSize: 13, color: 'var(--tinta-2)', margin: '6px 0' }}>
                  {tr(api.crmUse || api.description)}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {(api.moduleLabels || []).map((m) => (
                    <span key={m} className="selo mono" style={{ fontSize: 10 }}>
                      {tr(m)}
                    </span>
                  ))}
                  {api.stable === false && <span className="selo selo-alerta">{tr('instável')}</span>}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
