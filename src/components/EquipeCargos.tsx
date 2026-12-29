import React, { useEffect, useState } from 'react';
import { BriefcaseBusiness, Eye, KeyRound, Pencil, Plus, ShieldCheck, Trash2, UserX, Users } from 'lucide-react';
import { Kpi, KpiGrade } from './ui/Kit';
import { chamarRede, iniciarVerComo, useEu, useRede, type Acao, type Alcance, type Permissoes } from '../lib/rede';
import { ICONES_DE_CARGO, IconeCargo } from './IconeCargo';
import { Trans } from 'react-i18next';
import { tr } from '../i18n';
import { nomePadrao } from '../lib/nomes-padrao';

export type Cargo = {
  id: string;
  nome: string;
  icone: string;
  cor: string;
  descricao: string;
  criadoPor: string | null;
  /** Vazio: cargo da rede, vale em todas as empresas. */
  empresaId: string | null;
  empresa?: string | null;
  permissoes: Permissoes;
  pessoas: number;
};

const CORES = ['#16a34a', '#2563eb', '#9333ea', '#ea580c', '#db2777', '#0891b2', '#ca8a04', '#475569', '#dc2626', '#0f766e'];
const NOME_ACAO: Record<Acao, string> = { ver: tr('Ver'), criar: tr('Criar'), editar: tr('Editar'), apagar: tr('Apagar') };

// Cargos que o ZapFlow cria sozinho (server/permissoes.mjs): no banco ficam em português, na tela no idioma escolhido.
// Nome que a pessoa digitou passa igual.
const CARGOS_PADRAO = new Set([
  'Gestor de unidade',
  'Toca a unidade inteira e monta a equipe dela.',
  'Atendente',
  'Responde as conversas e cuida dos clientes.',
  'Vendedor',
  'Conversa, monta proposta e fecha pedido.',
  'Recepcionista',
  'Recebe quem chega, cuida da agenda e responde o primeiro contato.',
  'Financeiro',
  'Caixa, cobranças, despesas e relatórios.',
]);
export const textoDeCargo = (t: string) => (CARGOS_PADRAO.has(t) ? tr(t) : t);

type Rascunho = Omit<Cargo, 'id' | 'criadoPor' | 'pessoas' | 'empresa'> & { id?: string };
// Os blocos da Minha mesa (mesmos ids de server/mesa.mjs).
const BLOCOS_MESA: { id: string; nome: string; exige?: string }[] = [
  { id: 'recepcao', nome: tr('Recepção: quem vem hoje'), exige: 'agenda' },
  { id: 'agenda', nome: tr('Minha agenda de hoje') },
  { id: 'conversas', nome: tr('Conversas esperando'), exige: 'conversas' },
  { id: 'etapas', nome: tr('Minhas etapas e prazos'), exige: 'processos' },
  { id: 'propostas', nome: tr('Propostas esperando o cliente'), exige: 'propostas' },
  { id: 'comissoes', nome: tr('Minhas comissões') },
  { id: 'caixa', nome: tr('Caixa do dia'), exige: 'financeiro' },
  { id: 'equipe', nome: tr('Equipe hoje (precisa gerenciar equipe)') },
  { id: 'gargalos', nome: tr('O que está travando a unidade'), exige: 'processos' },
  { id: 'mural', nome: tr('Mural de avisos') },
  { id: 'horas', nome: tr('Minhas horas'), exige: 'processos' },
  { id: 'vendas', nome: tr('Vendas do mês e funil'), exige: 'funil' },
  { id: 'cobranca', nome: tr('Cobrança: quem deve e o que entra'), exige: 'financeiro' },
  { id: 'atendimento', nome: tr('Meu atendimento hoje'), exige: 'conversas' },
];

const vazio = (empresaId: string | null, nivel = 5): Rascunho => ({ nome: '', icone: 'briefcase', cor: CORES[1], descricao: '', empresaId, permissoes: { modulos: { painel: ['ver'] }, especiais: [], cards: [], alcance: {}, nivel, verValores: true } });

const ALCANCES: { id: Alcance; nome: string; ajuda: string }[] = [
  { id: 'meus', nome: tr('Só os meus'), ajuda: tr('Só o que é da pessoa: clientes da carteira dela, conversas que ela atende, processos que ela toca.') },
  { id: 'equipe', nome: tr('Minha equipe'), ajuda: tr('O dela e o de quem está abaixo dela na hierarquia, nesta unidade.') },
  { id: 'unidade', nome: tr('Unidade toda'), ajuda: tr('Tudo da unidade.') },
];
const NOME_ALCANCE: Record<Alcance, string> = { meus: tr('Só os meus'), equipe: tr('Equipe'), unidade: tr('Unidade') };
/** Alcance que vale de fato (as ações especiais antigas ainda abrem a unidade). */
function alcanceEfetivo(p: Permissoes, mod: string): Alcance {
  if (mod === 'conversas') return p.especiais.includes('ver_todas_conversas') ? 'unidade' : p.alcance?.conversas === 'equipe' ? 'equipe' : 'meus';
  if (mod === 'clientes' && p.especiais.includes('ver_toda_carteira')) return 'unidade';
  return p.alcance?.[mod] || 'unidade';
}

export function useCargos(soDaUnidade = false) {
  const [cargos, setCargos] = useState<Cargo[]>([]);
  const recarregar = async () => {
    const r = await fetch(`/api/rede/cargos${soDaUnidade ? '?escopo=unidade' : ''}`);
    if (r.ok) setCargos((await r.json()).cargos || []);
  };
  useEffect(() => {
    recarregar().catch(() => {});
  }, []);
  return { cargos, recarregar };
}

export function EquipeCargos({ cargos, recarregar, onToast, soDaUnidade = false }: { cargos: Cargo[]; recarregar: () => Promise<void>; onToast: (m: string) => void; soDaUnidade?: boolean }) {
  const eu = useEu();
  const rede = useRede();
  // Para quais empresas esta pessoa pode criar cargo (dentro da unidade, só a empresa dela).
  const empresaAtual = rede.empresaAtual?.id || null;
  const empresasDoCargo = rede.empresas.filter((e) =>
    soDaUnidade ? e.id === empresaAtual : eu.dono || e.unidades.some((u) => eu.unidadesGeridas.includes(u.id))
  );
  const padraoEmpresa = soDaUnidade || !eu.dono ? empresasDoCargo[0]?.id || null : null;
  // Grupos: os da rede primeiro, depois cada empresa.
  const grupos = [
    { id: '', titulo: tr('Da rede'), sub: tr('Valem em todas as empresas. Só o dono cria e muda.'), itens: cargos.filter((c) => !c.empresaId) },
    ...rede.empresas
      .map((e) => ({ id: e.id, titulo: nomePadrao(e.nome), sub: tr('Valem só nas unidades desta empresa.'), itens: cargos.filter((c) => c.empresaId === e.id) }))
      .filter((g) => g.itens.length),
  ];
  const cat = eu.catalogo;
  const [editando, setEditando] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  if (!cat) return null;

  const podeMexer = (c: Cargo) => eu.dono || (Boolean(c.empresaId) && c.criadoPor === eu.pessoa?.id);
  const comAlcance = new Set(cat.modulosComAlcance || []);
  const nivelMax = cat.nivelMax || 9;
  // Quem não é dono só cria cargo abaixo do próprio nível.
  const meuNivel = eu.dono ? 0 : eu.permissoes.nivel ?? 1;

  function mudarAlcance(mod: string, a: Alcance) {
    if (!editando) return;
    const alcance = { ...(editando.permissoes.alcance || {}) };
    if (a === 'unidade') delete alcance[mod];
    else alcance[mod] = a;
    let especiais = editando.permissoes.especiais;
    // Escolher um alcance menor em Conversas/Clientes desliga a ação sensível que abria tudo.
    if (mod === 'conversas' && a !== 'unidade') especiais = especiais.filter((x) => x !== 'ver_todas_conversas');
    if (mod === 'conversas' && a === 'unidade' && !especiais.includes('ver_todas_conversas')) especiais = [...especiais, 'ver_todas_conversas'];
    if (mod === 'clientes' && a !== 'unidade') especiais = especiais.filter((x) => x !== 'ver_toda_carteira');
    setEditando({ ...editando, permissoes: { ...editando.permissoes, alcance, especiais } });
  }

  function alternarAcao(mod: string, acao: Acao) {
    if (!editando) return;
    const atuais = editando.permissoes.modulos[mod] || [];
    let novas: Acao[];
    if (atuais.includes(acao)) {
      // Tirar "ver" tira tudo do módulo: sem ver, não dá para criar nem editar.
      novas = acao === 'ver' ? [] : atuais.filter((a) => a !== acao);
    } else {
      novas = cat!.acoes.filter((a) => atuais.includes(a) || a === acao || a === 'ver');
    }
    const modulos = { ...editando.permissoes.modulos };
    if (novas.length) modulos[mod] = novas;
    else delete modulos[mod];
    setEditando({ ...editando, permissoes: { ...editando.permissoes, modulos } });
  }

  function alternarMesa(id: string) {
    if (!editando) return;
    const lista = editando.permissoes.mesa || [];
    setEditando({ ...editando, permissoes: { ...editando.permissoes, mesa: lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id] } });
  }

  function alternarLista(campo: 'especiais' | 'cards', id: string) {
    if (!editando) return;
    const lista = editando.permissoes[campo];
    setEditando({ ...editando, permissoes: { ...editando.permissoes, [campo]: lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id] } });
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!editando) return;
    setOcupado(true);
    setErro('');
    try {
      const corpo = { nome: editando.nome, icone: editando.icone, cor: editando.cor, descricao: editando.descricao, permissoes: editando.permissoes, ...(editando.id ? {} : { empresaId: editando.empresaId }) };
      if (editando.id) await chamarRede(`/api/rede/cargos/${editando.id}`, 'PATCH', corpo);
      else await chamarRede('/api/rede/cargos', 'POST', corpo);
      await recarregar();
      onToast(editando.id ? tr('Cargo atualizado.') : tr('Cargo criado.'));
      setEditando(null);
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  // "Ver como" o cargo: abre a tela de uma pessoa que tem este cargo (e que eu posso ver).
  async function verComoCargo(c: Cargo) {
    setErro('');
    try {
      const r = await fetch('/api/rede/pessoas');
      const pessoas: { id: string; ativo: boolean; dono: boolean; editavel: boolean; acessos: { cargoId: string }[] }[] = (await r.json()).pessoas || [];
      const p = pessoas.find((x) => x.ativo && !x.dono && x.editavel && x.acessos.some((a) => a.cargoId === c.id));
      if (!p) throw new Error(tr('Ninguém com o cargo "{{cargo}}" que você possa ver.', { cargo: textoDeCargo(c.nome) }));
      await iniciarVerComo(p.id);
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  async function apagar(c: Cargo) {
    setErro('');
    try {
      await chamarRede(`/api/rede/cargos/${c.id}`, 'DELETE');
      await recarregar();
      onToast(tr('Cargo "{{cargo}}" apagado.', { cargo: textoDeCargo(c.nome) }));
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  return (
    <div className="pg-corpo">
      <div className="pg-barra">
        <span className="cg-legenda" aria-label={tr('Legenda')}>
          <span className="cg-perm n-1"><i aria-hidden><b /><b /><b /></i>{tr('só vê')}</span>
          <span className="cg-perm n-2"><i aria-hidden><b /><b /><b /></i>{tr('cria e edita')}</span>
          <span className="cg-perm n-3"><i aria-hidden><b /><b /><b /></i>{tr('também apaga')}</span>
        </span>
        {!editando && (
          <button className="pg-btn is-primario" type="button" onClick={() => setEditando(vazio(padraoEmpresa, Math.min(nivelMax, Math.max(5, meuNivel + 1))))}>
            <Plus size={15} /> {tr('Novo cargo')}
          </button>
        )}
      </div>
      {erro && (
        <div className="pg-erro" role="alert">
          <span>{erro}</span>
        </div>
      )}

      {editando && (
        <form className="pg-form" onSubmit={salvar}>
          <div className="cargo-cabeca">
            <IconeCargo icone={editando.icone} cor={editando.cor} tamanho={48} />
            <div className="rede-form-grade" style={{ flex: 1 }}>
              <label className="rede-campo rede-campo-2">
                <span>{tr('Nome do cargo')}</span>
                <input className="input" autoFocus value={editando.nome} placeholder={tr('Ex.: Recepção')} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} />
              </label>
              <label className="rede-campo rede-campo-2">
                <span>{tr('Vale para')}</span>
                {editando.id ? (
                  <input className="input" disabled value={editando.empresaId ? nomePadrao(rede.empresas.find((e) => e.id === editando.empresaId)?.nome) || tr('Empresa') : tr('Toda a rede')} />
                ) : (
                  <select className="input" value={editando.empresaId || ''} onChange={(e) => setEditando({ ...editando, empresaId: e.target.value || null })}>
                    {eu.dono && <option value="">{tr('Toda a rede (todas as empresas)')}</option>}
                    {empresasDoCargo.map((e) => (
                      <option key={e.id} value={e.id}>
                        {tr('Só {{empresa}}', { empresa: nomePadrao(e.nome) })}
                      </option>
                    ))}
                  </select>
                )}
              </label>
              <label className="rede-campo rede-campo-2">
                <span>{tr('Descrição')}</span>
                <input className="input" value={editando.descricao} placeholder={tr('O que essa pessoa faz')} onChange={(e) => setEditando({ ...editando, descricao: e.target.value })} />
              </label>
            </div>
          </div>

          <div className="rede-campo rede-campo-largo">
            <span>{tr('Ícone')}</span>
            <div className="cargo-icones" role="radiogroup" aria-label={tr('Ícone do cargo')}>
              {cat.icones.map((nome) => {
                const Icone = ICONES_DE_CARGO[nome];
                if (!Icone) return null;
                return (
                  <button
                    key={nome}
                    type="button"
                    role="radio"
                    aria-checked={editando.icone === nome}
                    aria-label={nome}
                    className={`cargo-icone-op ${editando.icone === nome ? 'on' : ''}`}
                    onClick={() => setEditando({ ...editando, icone: nome })}
                  >
                    <Icone size={18} />
                  </button>
                );
              })}
            </div>
          </div>
          <div className="rede-campo rede-campo-largo">
            <span>{tr('Cor')}</span>
            <div className="rede-cores" role="radiogroup" aria-label={tr('Cor do cargo')}>
              {CORES.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={editando.cor === c} aria-label={c} className={`rede-cor ${editando.cor === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setEditando({ ...editando, cor: c })} />
              ))}
            </div>
          </div>

          <h4>{tr('Hierarquia e valores')}</h4>
          <div className="cg-hier">
            <label className="cg-hier-nivel">
              <span>{tr('Nível')}</span>
              <select className="input" value={editando.permissoes.nivel ?? 5} onChange={(e) => setEditando({ ...editando, permissoes: { ...editando.permissoes, nivel: Number(e.target.value) } })}>
                {Array.from({ length: nivelMax }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n} disabled={n <= meuNivel}>
                    {n}
                    {n === 1 ? ` · ${tr('topo')}` : n === nivelMax ? ` · ${tr('base')}` : ''}
                    {n <= meuNivel ? ` (${tr('acima de você')})` : ''}
                  </option>
                ))}
              </select>
              <small>{tr('1 é o topo. Quem tem este cargo só gerencia pessoas e cargos de nível abaixo, e "Minha equipe" é quem está abaixo dele.')}</small>
            </label>
            <label className="cg-hier-valor">
              <input type="checkbox" checked={editando.permissoes.verValores !== false} onChange={(e) => setEditando({ ...editando, permissoes: { ...editando.permissoes, verValores: e.target.checked } })} />
              <span>
                <b>{tr('Vê valores em R$')}</b>
                <small>{tr('Desligado: vê pedidos, propostas e contratos, mas os valores saem em branco (também na API).')}</small>
              </span>
            </label>
          </div>

          <h4>{tr('O que este cargo pode fazer, e de quem')}</h4>
          <div className="cargo-matriz-rolagem">
            <table className="cargo-matriz">
              <thead>
                <tr>
                  <th scope="col">{tr('Módulo')}</th>
                  {cat.acoes.map((a) => (
                    <th key={a} scope="col">
                      {NOME_ACAO[a]}
                    </th>
                  ))}
                  <th scope="col" className="cg-th-alc" title={ALCANCES.map((a) => `${a.nome}: ${a.ajuda}`).join('\n')}>
                    {tr('Vê de quem')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {cat.modulos.map((m) => (
                  <tr key={m.id}>
                    <th scope="row">{tr(m.nome)}</th>
                    {cat.acoes.map((a) => (
                      <td key={a}>
                        <input
                          type="checkbox"
                          aria-label={tr('{{acao}} em {{modulo}}', { acao: NOME_ACAO[a], modulo: tr(m.nome) })}
                          checked={Boolean(editando.permissoes.modulos[m.id]?.includes(a))}
                          onChange={() => alternarAcao(m.id, a)}
                        />
                      </td>
                    ))}
                    <td className="cg-td-alc">
                      {comAlcance.has(m.id) && editando.permissoes.modulos[m.id]?.includes('ver') ? (
                        <span className="cg-seg" role="radiogroup" aria-label={tr('De quem vê em {{modulo}}', { modulo: tr(m.nome) })}>
                          {ALCANCES.map((a) => (
                            <button
                              key={a.id}
                              type="button"
                              role="radio"
                              title={a.ajuda}
                              aria-checked={alcanceEfetivo(editando.permissoes, m.id) === a.id}
                              className={alcanceEfetivo(editando.permissoes, m.id) === a.id ? 'on' : ''}
                              onClick={() => mudarAlcance(m.id, a.id)}
                            >
                              {NOME_ALCANCE[a.id]}
                            </button>
                          ))}
                        </span>
                      ) : (
                        <span className="cg-alc-fixo">{editando.permissoes.modulos[m.id]?.includes('ver') ? tr('Unidade') : ''}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h4>{tr('Ações sensíveis')}</h4>
          <div className="cargo-checks">
            {cat.especiais.map((e) => (
              <label key={e.id} className="rede-check">
                <input type="checkbox" checked={editando.permissoes.especiais.includes(e.id)} onChange={() => alternarLista('especiais', e.id)} />
                <span>{tr(e.nome)}</span>
              </label>
            ))}
          </div>

          <h4>{tr('Cards do painel')}</h4>
          <div className="cargo-checks">
            {cat.cards.map((c) => {
              const semModulo = c.exige && !editando.permissoes.modulos[c.exige]?.includes('ver');
              return (
                <label key={c.id} className="rede-check" title={semModulo ? tr('Este card só aparece se o cargo também puder ver o módulo dele.') : undefined}>
                  <input type="checkbox" checked={editando.permissoes.cards.includes(c.id)} onChange={() => alternarLista('cards', c.id)} />
                  <span>
                    {tr(c.nome)}
                    {semModulo && <small className="cargo-aviso"> ({tr('precisa ver {{modulo}}', { modulo: tr(cat.modulos.find((m) => m.id === c.exige)?.nome || '') })})</small>}
                  </span>
                </label>
              );
            })}
          </div>

          <h4>{tr('Minha mesa (tela inicial)')}</h4>
          <p className="cargo-ajuda">{tr('O que aparece primeiro para quem tem este cargo, nesta ordem. Nada marcado: o ZapFlow escolhe pelo que o cargo faz (recepção, vendas, financeiro, gestão…).')}</p>
          <div className="cargo-checks cargo-mesa">
            {BLOCOS_MESA.map((b) => {
              const lista = editando.permissoes.mesa || [];
              const pos = lista.indexOf(b.id);
              const semModulo = b.exige && !editando.permissoes.modulos[b.exige]?.includes('ver');
              return (
                <label key={b.id} className="rede-check" title={semModulo ? tr('Só aparece se o cargo também puder ver o módulo.') : undefined}>
                  <input type="checkbox" checked={pos >= 0} onChange={() => alternarMesa(b.id)} />
                  <span>
                    {pos >= 0 && <b className="cargo-ordem">{pos + 1}</b>}
                    {b.nome}
                    {semModulo && <small className="cargo-aviso"> ({tr('precisa ver {{modulo}}', { modulo: tr(cat.modulos.find((m) => m.id === b.exige)?.nome || '') })})</small>}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="pg-form-acoes">
            <button className="pg-btn" type="button" onClick={() => setEditando(null)}>
              {tr('Cancelar')}
            </button>
            <button className="pg-btn is-primario" type="submit" disabled={ocupado}>
              {editando.id ? tr('Salvar cargo') : tr('Criar cargo')}
            </button>
          </div>
        </form>
      )}

      {!editando && (
        <KpiGrade>
          <Kpi destaque icon={BriefcaseBusiness} rotulo={tr('Cargos')} valor={cargos.length} sub={tr('{{rede}} da rede · {{empresa}} de empresa', { rede: cargos.filter((c) => !c.empresaId).length, empresa: cargos.filter((c) => c.empresaId).length })} />
          <Kpi icon={Users} rotulo={tr('Pessoas com cargo')} valor={cargos.reduce((t, c) => t + c.pessoas, 0)} />
          <Kpi icon={ShieldCheck} rotulo={tr('Podem apagar algo')} valor={cargos.filter((c) => Object.values(c.permissoes.modulos).some((a) => a.includes('apagar'))).length} sub={tr('cargo(s) com permissão de apagar')} />
          <Kpi icon={UserX} rotulo={tr('Sem ninguém')} valor={cargos.filter((c) => !c.pessoas).length} sub={tr('cargo(s) sem pessoa')} />
        </KpiGrade>
      )}

      {grupos.map((g) => (
        <section key={g.id || 'rede'} className="cg-grupo" aria-label={g.titulo}>
          <header className="cg-grupo-cab">
            <h3>{g.titulo}</h3>
            <span>{g.sub}</span>
          </header>
          <div className="cg-grade">
            {[...g.itens].sort((a, b) => (a.permissoes.nivel ?? 5) - (b.permissoes.nivel ?? 5) || a.nome.localeCompare(b.nome)).map((c) => {
              const mods = Object.entries(c.permissoes.modulos);
              const nivel = (a: string[]) => (a.includes('apagar') ? 3 : a.includes('editar') || a.includes('criar') ? 2 : 1);
              return (
                <article key={c.id} className="cg-card" style={{ ['--cg' as string]: c.cor }}>
                  <header className="cg-card-cab">
                    <IconeCargo icone={c.icone} cor={c.cor} tamanho={40} />
                    <span className="cg-card-tit">
                      <strong>{textoDeCargo(c.nome)}</strong>
                      <small>{textoDeCargo(c.descricao) || tr('Sem descrição')}</small>
                    </span>
                    <span className="cg-nivel" title={tr('Nível na hierarquia (1 é o topo)')}>N{c.permissoes.nivel ?? 5}</span>
                  </header>
                  <div className="cg-como">
                    {(() => {
                      const restritos = mods.filter(([m]) => comAlcance.has(m) && alcanceEfetivo(c.permissoes, m) !== 'unidade');
                      return restritos.length ? (
                        <span>
                          {(() => {
                            const modulos = restritos.map(([m]) => tr(cat.modulos.find((x) => x.id === m)?.nome || m)).join(', ');
                            return restritos.every(([m]) => alcanceEfetivo(c.permissoes, m) === 'meus')
                              ? tr('Vê só o seu em {{modulos}}', { modulos })
                              : tr('Vê só o seu e da equipe em {{modulos}}', { modulos });
                          })()}
                        </span>
                      ) : (
                        <span>{tr('Vê a unidade toda')}</span>
                      );
                    })()}
                    {c.permissoes.verValores === false && <span className="cg-sem-rs">{tr('sem R$')}</span>}
                  </div>
                  <div className="cg-perms" title={mods.map(([m, a]) => `${tr(cat.modulos.find((x) => x.id === m)?.nome || m)}: ${a.map((x) => NOME_ACAO[x]).join(', ')}`).join('\n')}>
                    {mods.slice(0, 8).map(([m, a]) => (
                      <span key={m} className={`cg-perm n-${nivel(a)}`}>
                        <i aria-hidden><b /><b /><b /></i>
                        {tr(cat.modulos.find((x) => x.id === m)?.nome || m)}
                      </span>
                    ))}
                    {mods.length > 8 && <span className="cg-perm is-mais">+{mods.length - 8}</span>}
                    {!mods.length && <span className="cg-vazio">{tr('Nenhum módulo liberado')}</span>}
                  </div>
                  <footer className="cg-card-pe">
                    <span className="cg-meta">
                      <Users size={13} aria-hidden /> <Trans i18nKey="<b>{{count}}</b> pessoas" count={c.pessoas} components={{ b: <b className="num" /> }} />
                      {c.permissoes.especiais.length > 0 && (
                        <>
                          <KeyRound size={13} aria-hidden /> <Trans i18nKey="<b>{{count}}</b> especiais" count={c.permissoes.especiais.length} components={{ b: <b className="num" /> }} />
                        </>
                      )}
                    </span>
                    {(podeMexer(c) || c.pessoas > 0) && (
                      <span className="cg-acoes">
                        {c.pessoas > 0 && (eu.dono || eu.gerenciaEquipe) && (
                          <button className="pg-icone" type="button" aria-label={tr('Ver como {{nome}}', { nome: textoDeCargo(c.nome) })} title={tr('Ver como alguém deste cargo (só leitura)')} onClick={() => verComoCargo(c)}>
                            <Eye size={15} />
                          </button>
                        )}
                        {podeMexer(c) && (
                          <>
                        <button className="pg-icone" type="button" aria-label={tr('Editar {{nome}}', { nome: textoDeCargo(c.nome) })} title={tr('Editar cargo')} onClick={() => setEditando({ id: c.id, nome: c.nome, icone: c.icone, cor: c.cor, descricao: c.descricao, empresaId: c.empresaId, permissoes: { alcance: {}, nivel: 5, verValores: true, ...c.permissoes } })}>
                          <Pencil size={15} />
                        </button>
                        <button className="pg-icone" type="button" aria-label={tr('Apagar {{nome}}', { nome: textoDeCargo(c.nome) })} disabled={c.pessoas > 0} title={c.pessoas > 0 ? tr('Em uso: troque o cargo dessas pessoas antes.') : tr('Apagar cargo')} onClick={() => apagar(c)}>
                          <Trash2 size={15} />
                        </button>
                          </>
                        )}
                      </span>
                    )}
                  </footer>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
