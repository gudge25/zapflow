// Central › Conexões: o padrão de conexões de cada empresa (IA, voz, Pix, e-mail…).
// As unidades herdam o padrão; cada uma pode usar a própria, a não ser que a empresa trave.
// WhatsApp, MCP e Agenda (Google) são sempre de cada unidade.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Check, Lock, LockOpen, Store, Upload, X } from 'lucide-react';
import { chamar } from '../lib/processos';
import { ConnectionsHub } from './ConnectionsHub';
import type { BootstrapData } from '../types';
import { Trans } from 'react-i18next';
import { tr } from '../i18n';
import { nomePadrao } from '../lib/nomes-padrao';

type Empresa = { id: string; nome: string; cor: string; unidades: number };
type UnidadeModo = { id: string; nome: string; modo: 'herdar' | 'propria'; temPropria: boolean; propria: string | null };
type Grupo = { id: string; nome: string; padrao: string | null; travado: boolean; unidades: UnidadeModo[] };
type Visao = { empresaId: string; grupos: Grupo[] };
type Nomes = Record<string, Record<string, string>>; // grupo → provedor → nome

async function carregarNomes(empresaId: string): Promise<Nomes> {
  const out = await chamar<{ groups: { id: string; provedores: { id: string; nome: string }[] }[] }>(`/api/system/connections?nivel=empresa&empresa=${encodeURIComponent(empresaId)}`);
  return Object.fromEntries((out.groups || []).map((g) => [g.id, Object.fromEntries(g.provedores.map((p) => [p.id, tr(p.nome)]))]));
}

/**
 * Assistente "padrões da empresa": o que uma unidade usa vira o padrão, e as unidades passam a herdar.
 * Abre sozinho quando a empresa ganha a 2ª unidade, e pela Central › Conexões.
 */
export function AssistentePadroes({
  empresaId,
  empresaNome,
  origemId,
  fechar,
  onFeito,
  onToast,
}: {
  empresaId: string;
  empresaNome: string;
  origemId?: string;
  fechar: () => void;
  onFeito?: () => void;
  onToast: (m: string) => void;
}) {
  const [visao, setVisao] = useState<Visao | null>(null);
  const [nomes, setNomes] = useState<Nomes>({});
  const [origem, setOrigem] = useState(origemId || '');
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    Promise.all([chamar<Visao>(`/api/padroes/empresa/${empresaId}`), carregarNomes(empresaId)]).then(
      ([v, n]) => {
        setVisao(v);
        setNomes(n);
        // Sem origem escolhida: a unidade com mais conexões próprias.
        if (!origemId) {
          const conta = new Map<string, number>();
          for (const g of v.grupos) for (const u of g.unidades) if (u.temPropria) conta.set(u.id, (conta.get(u.id) || 0) + 1);
          const melhor = [...conta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || v.grupos[0]?.unidades[0]?.id || '';
          setOrigem(melhor);
        }
      },
      (e) => setErro(e instanceof Error ? e.message : tr('Falha ao carregar.'))
    );
  }, [empresaId, origemId]);

  const unidades = visao?.grupos[0]?.unidades || [];
  const disponiveis = useMemo(() => (visao?.grupos || []).filter((g) => g.unidades.find((u) => u.id === origem)?.temPropria), [visao, origem]);
  useEffect(() => setMarcados(new Set(disponiveis.filter((g) => !g.padrao).map((g) => g.id))), [disponiveis]);
  const nomeOrigem = nomePadrao(unidades.find((u) => u.id === origem)?.nome) || tr('a unidade');

  const subir = async () => {
    setOcupado(true);
    setErro('');
    try {
      const r = await chamar<{ subidos: string[] }>(`/api/padroes/empresa/${empresaId}/subir`, { method: 'POST', body: { unidadeId: origem, grupos: [...marcados] } });
      const nomesSubidos = (visao?.grupos || []).filter((g) => r.subidos.includes(g.id)).map((g) => tr(g.nome));
      onToast(nomesSubidos.length ? tr('{{grupos}}: agora é padrão da empresa', { grupos: nomesSubidos.join(', ') }) : tr('Nada mudou.'));
      onFeito?.();
      fechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Não deu para subir.'));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label={tr('Padrões da empresa')} onClick={fechar}>
      <section className="proposal-drawer pz-assistente" onClick={(e) => e.stopPropagation()}>
        <div className="proposal-drawer-head">
          <div>
            <span className="proposal-kicker">{tr('PADRÕES DA EMPRESA')}</span>
            <h2>{tr('O que vale para todas as unidades de {{empresa}}', { empresa: nomePadrao(empresaNome) })}</h2>
          </div>
          <button type="button" className="pg-icone" aria-label={tr('Fechar')} onClick={fechar}>
            <X size={16} />
          </button>
        </div>
        <p className="pz-texto">
          {tr('Escolha o que')} <strong>{nomeOrigem}</strong> {tr('já usa e deve virar o padrão. As outras unidades passam a usar o mesmo, sem configurar de novo. Cada unidade ainda pode usar uma própria, a não ser que você trave.')}
        </p>
        {unidades.length > 1 && (
          <label className="pz-origem">
            <span>{tr('Trazer de')}</span>
            <select className="input" value={origem} onChange={(e) => setOrigem(e.target.value)}>
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {nomePadrao(u.nome)}
                </option>
              ))}
            </select>
          </label>
        )}
        {erro && <p className="proposal-error" role="alert">{erro}</p>}
        {!visao ? (
          <p className="cab-vazio">{tr('Carregando…')}</p>
        ) : disponiveis.length === 0 ? (
          <p className="cab-vazio">{tr('{{unidade}} ainda não tem conexão que possa virar padrão (IA, voz, Pix, e-mail…). O WhatsApp é sempre de cada unidade.', { unidade: nomeOrigem })}</p>
        ) : (
          <ul className="pz-lista">
            {disponiveis.map((g) => {
              const u = g.unidades.find((x) => x.id === origem);
              const on = marcados.has(g.id);
              return (
                <li key={g.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() =>
                        setMarcados((m) => {
                          const n = new Set(m);
                          if (on) n.delete(g.id);
                          else n.add(g.id);
                          return n;
                        })
                      }
                    />
                    <span>
                      <strong>{tr(g.nome)}</strong>
                      <small>
                        {nomes[g.id]?.[u?.propria || ''] || u?.propria || tr('configurado')}
                        {g.padrao && <> · {tr('substitui o padrão atual ({{atual}})', { atual: nomes[g.id]?.[g.padrao] || g.padrao })}</>}
                      </small>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <p className="pz-nota">{tr('Fica de fora: WhatsApp, Agenda (login do Google) e MCP, que são de cada unidade.')}</p>
        <div className="pg-form-acoes">
          <button className="pg-btn" type="button" onClick={fechar}>
            {tr('Agora não')}
          </button>
          <button className="pg-btn is-primario" type="button" disabled={ocupado || marcados.size === 0} onClick={subir}>
            <Upload size={14} /> {tr('Virar padrão da empresa')}
          </button>
        </div>
      </section>
    </aside>
  );
}

export function ConexoesDaEmpresa({ onToast }: { onToast: (m: string) => void }) {
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [empresa, setEmpresa] = useState('');
  const [visao, setVisao] = useState<Visao | null>(null);
  const [nomes, setNomes] = useState<Nomes>({});
  const [assistente, setAssistente] = useState(false);
  const [versao, setVersao] = useState(0); // o assistente mudou o padrão: o editor recarrega
  const [erro, setErro] = useState('');

  useEffect(() => {
    chamar<{ empresas: Empresa[] }>('/api/rede/padroes').then(
      (r) => {
        setEmpresas(r.empresas);
        setEmpresa((e) => e || r.empresas.find((x) => x.unidades > 1)?.id || r.empresas[0]?.id || '');
      },
      (e) => setErro(e instanceof Error ? e.message : tr('Falha ao carregar.'))
    );
  }, []);
  const carregar = useCallback(async () => {
    if (!empresa) return;
    try {
      const [v, n] = await Promise.all([chamar<Visao>(`/api/padroes/empresa/${empresa}`), carregarNomes(empresa)]);
      setVisao(v);
      setNomes(n);
      setErro('');
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Falha ao carregar.'));
    }
  }, [empresa]);
  useEffect(() => {
    setVisao(null);
    void carregar();
  }, [carregar]);

  const travar = async (g: Grupo) => {
    try {
      setVisao(await chamar<Visao>(`/api/padroes/empresa/${empresa}/trava`, { method: 'PUT', body: { grupo: g.id, travado: !g.travado } }));
      onToast(g.travado ? tr('{{grupo}}: cada unidade pode usar a própria', { grupo: tr(g.nome) }) : tr('{{grupo}}: todas as unidades usam o padrão', { grupo: tr(g.nome) }));
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Não deu para travar.'));
    }
  };

  const emp = empresas?.find((e) => e.id === empresa);
  const comPadrao = (visao?.grupos || []).filter((g) => g.padrao).length;
  const herdando = (visao?.grupos || []).reduce((n, g) => n + (g.padrao ? g.unidades.filter((u) => u.modo === 'herdar').length : 0), 0);
  const nomeDe = (gid: string, pid: string | null) => (pid ? nomes[gid]?.[pid] || pid : '');

  if (!empresas) return <p className="cab-vazio">{erro || tr('Carregando…')}</p>;
  if (!empresas.length) return <p className="cab-vazio">{tr('Você não define os padrões de nenhuma empresa. Quem define é o dono ou o gestor da empresa.')}</p>;

  return (
    <div className="rge pz">
      <div className="rge-topo">
        {empresas.length > 1 && (
          <div className="rge-empresas" role="tablist" aria-label={tr('Empresa')}>
            {empresas.map((e) => (
              <button key={e.id} type="button" role="tab" aria-selected={e.id === empresa} className={e.id === empresa ? 'active' : ''} onClick={() => setEmpresa(e.id)}>
                <i style={{ background: e.cor }} aria-hidden /> {nomePadrao(e.nome)} <small>{tr('{{count}} unidades', { count: e.unidades })}</small>
              </button>
            ))}
          </div>
        )}
        <div className="pz-acoes">
          <span className="pz-resumo">
            <b className="num">{comPadrao}</b> {tr('de {{total}} conexões com padrão', { total: visao?.grupos.length ?? 0 })} · <Trans i18nKey="<b>{{count}}</b> usos do padrão" count={herdando} components={{ b: <b className="num" /> }} /> {tr('nas {{count}} unidades', { count: emp?.unidades ?? 0 })}
          </span>
          <button type="button" className="btn" onClick={() => setAssistente(true)}>
            <Upload size={14} /> {tr('Trazer de uma unidade')}
          </button>
        </div>
      </div>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}

      {!visao ? (
        <p className="cab-vazio">{tr('Carregando…')}</p>
      ) : (
        <section className="pz-mapa" aria-label={tr('Como cada unidade está')}>
          <table>
            <thead>
              <tr>
                <th>{tr('Conexão')}</th>
                <th>{tr('Padrão da empresa')}</th>
                {(visao.grupos[0]?.unidades || []).map((u) => (
                  <th key={u.id}>{nomePadrao(u.nome)}</th>
                ))}
                <th aria-label={tr('Trava')} />
              </tr>
            </thead>
            <tbody>
              {visao.grupos.map((g) => (
                <tr key={g.id} className={g.travado ? 'travada' : ''}>
                  <th scope="row">{tr(g.nome)}</th>
                  <td>{g.padrao ? <b>{nomeDe(g.id, g.padrao)}</b> : <span className="pz-sem">{tr('cada unidade usa a sua')}</span>}</td>
                  {g.unidades.map((u) => {
                    const usaPadrao = Boolean(g.padrao) && u.modo === 'herdar';
                    return (
                      <td key={u.id} title={usaPadrao ? tr('Usa o padrão da empresa') : u.temPropria ? tr('Usa a própria') : tr('Não configurado')}>
                        {usaPadrao ? (
                          <span className="pz-uso is-padrao"><Building2 size={12} aria-hidden /> {tr('padrão')}</span>
                        ) : u.temPropria ? (
                          <span className="pz-uso"><Store size={12} aria-hidden /> {nomeDe(g.id, u.propria) || tr('própria')}</span>
                        ) : (
                          <span className="pz-sem">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="pz-trava-cel">
                    {g.padrao && (
                      <button
                        type="button"
                        className={`pz-trava ${g.travado ? 'on' : ''}`}
                        aria-pressed={g.travado}
                        title={g.travado ? tr('Travado: todas as unidades usam o padrão. Clique para liberar.') : tr('Liberado: cada unidade escolhe. Clique para travar.')}
                        onClick={() => travar(g)}
                      >
                        {g.travado ? <Lock size={13} /> : <LockOpen size={13} />} {g.travado ? tr('Travado') : tr('Liberado')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="pz-editor">
        <h3>
          <Check size={15} aria-hidden /> {tr('Editar o padrão de {{empresa}}', { empresa: nomePadrao(emp?.nome) || tr('empresa') })}
        </h3>
        <p className="pz-texto">{tr('O que você salvar aqui passa a valer, na hora, para todas as unidades que usam o padrão.')}</p>
        {empresa && (
          <ConnectionsHub
            key={`${empresa}-${versao}`}
            nivelEmpresa={empresa}
            onPadraoSalvo={() => void carregar()}
            subTab="provedores"
            onSubTabChange={() => {}}
            data={{} as BootstrapData}
            mcpSnippet=""
            refreshBootstrap={async () => {}}
            onOpenOnboarding={() => {}}
            onToast={onToast}
          />
        )}
      </section>

      {assistente && emp && <AssistentePadroes empresaId={emp.id} empresaNome={emp.nome} fechar={() => setAssistente(false)} onFeito={() => { void carregar(); setVersao((v) => v + 1); }} onToast={onToast} />}
    </div>
  );
}
