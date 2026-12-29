// A fachada da Sua Operação: quem é a empresa, se está viva agora e os
// números que importam, em cima de tudo. Embaixo, a navegação da sala.
import { simbolo } from '../lib/moeda';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, MessageCircle, Bot, AlertTriangle } from 'lucide-react';
import type { BootstrapData } from '../types';
import { useRede } from '../lib/rede';
import { tr, dateLocale } from '../i18n';
import { nomePadrao } from '../lib/nomes-padrao';

export type AbaSala = 'mapa' | 'planta';

const brl = (v: number) =>
  v >= 100000
    ? tr('R$ {{valor}} mil', { valor: (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) })
    : `${simbolo()} ${Math.round(v).toLocaleString('pt-BR')}`;

const semMovimento = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Número que sobe até o valor (só na primeira vez e quando muda). */
function useContagem(alvo: number, dur = 1100) {
  const [v, setV] = useState(() => (semMovimento() ? alvo : 0));
  const de = useRef(v);
  useEffect(() => {
    if (semMovimento()) {
      setV(alvo);
      return;
    }
    const ini = performance.now();
    const origem = de.current;
    let raf = 0;
    const passo = (t: number) => {
      const k = Math.min(1, (t - ini) / dur);
      const e = 1 - Math.pow(1 - k, 4);
      const atual = origem + (alvo - origem) * e;
      de.current = atual;
      setV(atual);
      if (k < 1) raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [alvo, dur]);
  return v;
}

function Relogio() {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setAgora(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return <time className="op-relogio">{agora.toLocaleTimeString(dateLocale())}</time>;
}

function Numero({ rotulo, valor, formato, sub, alerta, serie, onClick, atraso }: {
  rotulo: string;
  valor: number;
  formato: (n: number) => string;
  sub: React.ReactNode;
  alerta?: boolean;
  serie?: number[];
  onClick?: () => void;
  atraso: number;
}) {
  const n = useContagem(valor);
  const max = serie ? Math.max(1, ...serie) : 1;
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={`op-num ${alerta ? 'is-alerta' : ''}`} style={{ animationDelay: `${atraso}ms` }} {...(onClick ? { type: 'button' as const, onClick } : {})}>
      <span className="op-num-rotulo">{rotulo}</span>
      <strong className="op-num-valor">{formato(n)}</strong>
      <span className="op-num-sub">{sub}</span>
      {serie && (
        <svg className="op-num-serie" viewBox={`0 0 ${serie.length * 10} 24`} preserveAspectRatio="none" aria-hidden>
          {serie.map((s, i) => {
            const h = Math.max(2, (s / max) * 22);
            return <rect key={i} x={i * 10 + 1.5} y={24 - h} width="7" height={h} rx="1.5" className={i === serie.length - 1 ? 'is-hoje' : ''} />;
          })}
        </svg>
      )}
    </Tag>
  );
}

export function OperacaoFachada({
  data,
  aba,
  temMapa,
  agentesAtivos,
  alertas,
  onVoltarAoMapa,
  onIr,
}: {
  data: BootstrapData;
  aba: AbaSala;
  temMapa: boolean;
  agentesAtivos: number;
  alertas: number;
  onVoltarAoMapa: () => void;
  onIr: (tab: string) => void;
}) {
  const rede = useRede();
  const perfil = data.companyProfile;
  const nome = (perfil?.companyName || nomePadrao(rede.empresaAtual?.nome) || tr('Sua empresa')).trim();
  const iniciais = nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || 'Z';
  const un = rede.unidadeAtual;
  const ondeFica = un?.cidade ? `${un.cidade}${un.uf ? `/${un.uf}` : ''}` : '';
  const linha = [perfil?.segment, nomePadrao(un?.nome), ondeFica, perfil?.businessHours].filter(Boolean).join(' · ');
  const um = data.unifiedMetrics;
  const wa = data.whatsapp?.status === 'connected';
  const aguardando = um?.conversations.awaitingReplyCount ?? 0;
  const serie = um?.finance.activitySeries7d?.map((d) => d.receivedBrl) || [];
  const recebido7 = serie.reduce((s, v) => s + v, 0);
  const conv = um?.commercial.conversionRatePct;
  const totalAgentes = data.agents.length;

  return (
    <header className="op-fachada">
      <div className="op-id">
        <div className="op-monograma" aria-hidden>
          <span>{iniciais}</span>
        </div>
        <div className="op-id-texto">
          <h2 className="op-nome">{nome}</h2>
          {linha && <p className="op-linha">{linha}</p>}
        </div>
        <ul className="op-estado" aria-label={tr('Estado agora')}>
          <li className="op-estado-vivo">
            <i aria-hidden /> {tr('Ao vivo')} <Relogio />
          </li>
          <li>
            <button type="button" className={wa ? '' : 'is-ruim'} onClick={() => onIr('connections')} title={tr('Abrir conexões')}>
              <MessageCircle size={13} aria-hidden /> {wa ? tr('WhatsApp conectado') : tr('WhatsApp desconectado')}
            </button>
          </li>
          <li>
            <Bot size={13} aria-hidden /> {tr('{{ativos}} de {{count}} agentes ativos', { ativos: agentesAtivos, count: totalAgentes })}
          </li>
          {alertas > 0 && (
            <li className="is-atencao">
              <AlertTriangle size={13} aria-hidden /> {tr('{{count}} alertas', { count: alertas })}
            </li>
          )}
        </ul>
      </div>

      {aba === 'planta' && temMapa ? (
        <nav className="op-trilha" aria-label={tr('Onde você está')}>
          <button type="button" onClick={onVoltarAoMapa}>
            <ArrowLeft size={14} /> {tr('Mapa')}
          </button>
          <span aria-hidden>/</span>
          <strong>{tr('Dentro da {{nome}}', { nome })}</strong>
        </nav>
      ) : (
        <div className="op-numeros">
          <Numero
            atraso={0}
            rotulo={tr('Fechado até hoje')}
            valor={um?.commercial.closedDealsValueBrl ?? 0}
            formato={brl}
            sub={<>{tr('{{count}} vendas', { count: um?.commercial.closedDealsCount ?? 0 })}{conv != null ? <> · <b>{Math.round(conv)}%</b> {tr('de conversão')}</> : null}</>}
          />
          <Numero atraso={0} rotulo={tr('Em negociação')} valor={um?.commercial.negotiationValueBrl ?? 0} formato={brl} sub={tr('{{count}} conversas abertas', { count: um?.commercial.negotiationCount ?? 0 })} onClick={() => onIr('kanban')} />
          <Numero
            atraso={0}
            rotulo={tr('Esperando resposta')}
            valor={aguardando}
            formato={(n) => String(Math.round(n))}
            sub={aguardando > 0 ? tr('responder agora →') : tr('ninguém esperando')}
            alerta={aguardando > 0}
            onClick={() => onIr('inbox')}
          />
          <Numero atraso={0} rotulo={tr('Pedidos rodando')} valor={um?.orders.activeCount ?? 0} formato={(n) => String(Math.round(n))} sub={tr('{{count}} entraram hoje', { count: um?.orders.todayCount ?? 0 })} onClick={() => onIr('kanban')} />
          <Numero
            atraso={0}
            rotulo={tr('Entrou no caixa · 7 dias')}
            valor={recebido7}
            formato={brl}
            sub={recebido7 > 0 ? tr('hoje {{valor}}', { valor: brl(serie[serie.length - 1] || 0) }) : tr('nada recebido na semana')}
            serie={serie.some((v) => v > 0) ? serie : undefined}
            onClick={() => onIr('cash')}
          />
        </div>
      )}
    </header>
  );
}
