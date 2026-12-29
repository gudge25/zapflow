import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArchiveRestore, BriefcaseBusiness, Eye, Building2, Download, LogIn, Pencil, Plus, Search, UserCheck, UserPlus, UserX, UsersRound, X } from 'lucide-react';
import { Avatar, Distribuicao, Kpi, KpiGrade, Painel } from './ui/Kit';
import { Desligamento } from './Desligamento';
import { abrirUnidade, carregarEu, carregarRede, chamarRede, iniciarVerComo, useEu, useRede, type Empresa, type Unidade } from '../lib/rede';
import { EquipeCargos, textoDeCargo, useCargos, type Cargo } from './EquipeCargos';
import { IconeCargo } from './IconeCargo';
import { buscarCep, digitosDoCep, mascaraCep, podeTrocar, type EnderecoDoCep } from '../lib/cep';
import { AuditoriaRede } from './AuditoriaRede';
import { AssistentePadroes } from './ConexoesDaEmpresa';
import { tr } from '../i18n';
import { carregarPais, useNoBrasil, type Pais } from '../lib/pais';
import { nomePadrao } from '../lib/nomes-padrao';

type Props = { onToast: (msg: string) => void; secao: 'empresas' | 'pessoas' | 'cargos' | 'auditoria'; /** Dentro da unidade: só a equipe e a auditoria dela. */ soDaUnidade?: boolean };

type Pessoa = {
  id: string;
  nome: string;
  email: string;
  dono: boolean;
  ativo: boolean;
  editavel: boolean;
  acessos: Acesso[];
};
type Acesso = { tipo: 'empresa' | 'unidade'; alvoId: string; cargoId: string | null };

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
// Cores das empresas são dado (identificam cada empresa no mapa e na troca de unidade).
const CORES = ['#16a34a', '#2563eb', '#9333ea', '#ea580c', '#db2777', '#0891b2', '#ca8a04', '#475569'];

type FormUnidade = { nome: string; cep: string; endereco: string; cidade: string; uf: string; raioKm: string; copiarDe: string };
const unidadeVazia: FormUnidade = { nome: '', cep: '', endereco: '', cidade: '', uf: '', raioKm: '10', copiarDe: '' };

function CamposUnidade({ v, set, unidades, comCopia, pais = 'BR' }: { v: FormUnidade; set: (v: FormUnidade) => void; unidades?: Unidade[]; comCopia?: boolean; pais?: Pais }) {
  // CEP com 8 dígitos: preenche endereço, cidade e UF (só o que está vazio ou veio do CEP anterior).
  // Fora do Brasil (empresa do formulário): código postal livre, sem máscara nem busca, e estado em texto.
  // A busca também depende da empresa aberta, porque o servidor bloqueia /api/mapa/cep fora do Brasil.
  const abertaNoBrasil = useNoBrasil();
  const brasil = pais === 'BR';
  const comBusca = brasil && abertaNoBrasil;
  const atual = useRef({ v, set });
  atual.current = { v, set };
  const doCep = useRef<(EnderecoDoCep & { cep: string }) | null>(null);
  const [cepAviso, setCepAviso] = useState<{ tipo: 'buscando' | 'ok' | 'erro'; texto: string } | null>(null);
  async function mudarCep(valor: string) {
    if (!brasil) return set({ ...v, cep: valor });
    const cep = mascaraCep(valor);
    set({ ...v, cep });
    if (!comBusca) return;
    const d = digitosDoCep(cep);
    if (d.length !== 8) return setCepAviso(null);
    if (doCep.current?.cep === d) return;
    setCepAviso({ tipo: 'buscando', texto: tr('Buscando o endereço…') });
    try {
      const e = await buscarCep(d);
      const antes = doCep.current;
      doCep.current = { ...e, cep: d };
      const { v: agora, set: gravar } = atual.current;
      if (digitosDoCep(agora.cep) !== d) return;
      gravar({
        ...agora,
        endereco: e.endereco && podeTrocar(agora.endereco, antes?.endereco) ? e.endereco : agora.endereco,
        cidade: e.cidade && podeTrocar(agora.cidade, antes?.cidade) ? e.cidade : agora.cidade,
        uf: e.uf && UFS.includes(e.uf) && podeTrocar(agora.uf, antes?.uf) ? e.uf : agora.uf,
      });
      setCepAviso({ tipo: 'ok', texto: [e.cidade, e.uf].filter(Boolean).join(' / ') || tr('CEP encontrado') });
    } catch (err) {
      setCepAviso({ tipo: 'erro', texto: err instanceof Error ? err.message : tr('Não achei esse CEP.') });
    }
  }
  return (
    <div className="rede-form-grade">
      <label className="rede-campo rede-campo-3">
        <span>{tr('Nome da unidade')}</span>
        <input className="input" value={v.nome} placeholder={tr('Ex.: Savassi')} onChange={(e) => set({ ...v, nome: e.target.value })} />
      </label>
      <label className="rede-campo">
        <span>{brasil ? tr('CEP') : tr('Código postal')}</span>
        <input className="input mono" inputMode={brasil ? 'numeric' : 'text'} autoComplete="postal-code" value={v.cep} placeholder={brasil ? '00000-000' : undefined} onChange={(e) => mudarCep(e.target.value)} />
        {cepAviso && <small className={`cli360-cep-status ${cepAviso.tipo}`} aria-live="polite">{cepAviso.texto}</small>}
      </label>
      <label className="rede-campo rede-campo-largo">
        <span>{tr('Endereço')}</span>
        <input className="input" value={v.endereco} placeholder={tr('Rua, número, bairro')} onChange={(e) => set({ ...v, endereco: e.target.value })} />
      </label>
      <label className="rede-campo rede-campo-2">
        <span>{tr('Cidade')}</span>
        <input className="input" value={v.cidade} onChange={(e) => set({ ...v, cidade: e.target.value })} />
      </label>
      {brasil ? (
        <label className="rede-campo">
          <span>{tr('UF')}</span>
          <select className="input" value={v.uf} onChange={(e) => set({ ...v, uf: e.target.value })}>
            <option value="">—</option>
            {UFS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="rede-campo">
          <span>{tr('Estado / região')}</span>
          <input className="input" value={v.uf} onChange={(e) => set({ ...v, uf: e.target.value })} />
        </label>
      )}
      <label className="rede-campo">
        <span>{tr('Raio (km)')}</span>
        <input className="input mono" inputMode="decimal" value={v.raioKm} onChange={(e) => set({ ...v, raioKm: e.target.value })} />
      </label>
      {comCopia && unidades && (
        <label className="rede-campo rede-campo-largo">
          <span>{tr('Começar com a configuração de')}</span>
          <select className="input" value={v.copiarDe} onChange={(e) => set({ ...v, copiarDe: e.target.value })}>
            <option value="">{tr('Nada (unidade em branco)')}</option>
            {unidades.map((u) => (
              <option key={u.id} value={u.id}>
                {nomePadrao(u.nome)}
              </option>
            ))}
          </select>
          <small>{tr('Copia perfil da empresa, etapas do funil, agentes, fluxos e modelos de documento. Senhas, tokens e conexões não são copiados.')}</small>
        </label>
      )}
    </div>
  );
}

function CampoPais({ valor, mudar }: { valor: Pais; mudar: (p: Pais) => void }) {
  return (
    <label className="rede-campo rede-campo-largo">
      <span>{tr('País da empresa')}</span>
      <select className="input" value={valor} onChange={(e) => mudar(e.target.value === 'OUTRO' ? 'OUTRO' : 'BR')}>
        <option value="BR">{tr('Brasil')}</option>
        <option value="OUTRO">{tr('Outro país')}</option>
      </select>
      <small>{tr('Fora do Brasil, Pix, busca de CEP, DataJud, índices do Banco Central e gateways brasileiros ficam escondidos.')}</small>
    </label>
  );
}

function corpoUnidade(v: FormUnidade) {
  return { nome: v.nome, cep: v.cep, endereco: v.endereco, cidade: v.cidade, uf: v.uf, raioKm: Number(v.raioKm.replace(',', '.')) || 10 };
}

export function RedeModule({ onToast, secao, soDaUnidade = false }: Props) {
  const rede = useRede();
  const eu = useEu();
  const { cargos, recarregar: recarregarCargos } = useCargos(soDaUnidade);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [assistente, setAssistente] = useState<{ empresaId: string; empresaNome: string; origemId: string } | null>(null);
  const [erro, setErro] = useState('');
  const [novaEmpresa, setNovaEmpresa] = useState<null | { nome: string; segmento: string; cor: string; pais: Pais; unidade: FormUnidade }>(null);
  const [novaUnidadeEm, setNovaUnidadeEm] = useState<string>('');
  const [formUnidade, setFormUnidade] = useState<FormUnidade>(unidadeVazia);
  const [editando, setEditando] = useState<null | { id: string; v: FormUnidade }>(null);
  const [editandoEmpresa, setEditandoEmpresa] = useState<null | { id: string; nome: string; segmento: string; cor: string; pais: Pais }>(null);
  const [novaPessoa, setNovaPessoa] = useState<null | { nome: string; email: string; senha: string; acessos: Pessoa['acessos'] }>(null);
  const [acessosDe, setAcessosDe] = useState<null | { id: string; acessos: Pessoa['acessos'] }>(null);
  const [desligarDe, setDesligarDe] = useState<string | null>(null);
  const [busca, setBusca] = useState('');

  const todasUnidades = useMemo(() => rede.empresas.flatMap((e) => e.unidades), [rede.empresas]);
  const nomeDoAlvo = (a: Pessoa['acessos'][number]) =>
    a.tipo === 'empresa'
      ? tr('{{empresa}} · todas as unidades', { empresa: nomePadrao(rede.empresas.find((e) => e.id === a.alvoId)?.nome) || '?' })
      : nomePadrao(todasUnidades.find((u) => u.id === a.alvoId)?.nome) || '?';

  async function recarregarPessoas() {
    const r = await fetch(`/api/rede/pessoas${soDaUnidade ? '?escopo=unidade' : ''}`);
    if (r.ok) setPessoas((await r.json()).pessoas || []);
  }

  useEffect(() => {
    carregarRede().catch(() => {});
    carregarEu().catch(() => {});
    recarregarPessoas().catch(() => {});
  }, []);

  async function agir(fn: () => Promise<unknown>, ok: string) {
    setOcupado(true);
    setErro('');
    try {
      await fn();
      await carregarRede();
      onToast(ok);
      return true;
    } catch (e) {
      setErro((e as Error).message);
      return false;
    } finally {
      setOcupado(false);
    }
  }

  if (!rede.carregado || !eu.carregado) return <div className="pg-vazio">{tr('Carregando…')}</div>;
  // Gestor só oferece as unidades que gerencia; o dono oferece todas.
  // Dentro da unidade, a pessoa nova entra nesta unidade; o resto é na Central.
  const empresasParaAcesso = (
    rede.dono ? rede.empresas : rede.empresas.map((e) => ({ ...e, unidades: e.unidades.filter((u) => eu.unidadesGeridas.includes(u.id)) }))
  )
    .map((e) => (soDaUnidade ? { ...e, unidades: e.unidades.filter((u) => u.id === rede.unidadeAtual?.id) } : e))
    .filter((e) => e.unidades.length);
  const cargoPorId = (id: string | null) => cargos.find((c) => c.id === id);
  const avisoErro = erro && (
    <div className="pg-erro" role="alert">
      <span>{erro}</span>
      <button type="button" onClick={() => setErro('')} aria-label={tr('Fechar aviso')}>
        <X size={14} />
      </button>
    </div>
  );

  if (secao === 'cargos') return <EquipeCargos cargos={cargos} recarregar={recarregarCargos} onToast={onToast} soDaUnidade={soDaUnidade} />;
  if (secao === 'auditoria') return <AuditoriaRede pessoas={pessoas} unidades={todasUnidades} unidadeFixa={soDaUnidade ? rede.unidadeAtual?.id : undefined} />;

  if (secao === 'pessoas') {
    const t = busca.trim().toLowerCase();
    const lista = pessoas.filter((p) => !t || p.nome.toLowerCase().includes(t) || p.email.toLowerCase().includes(t));
    const ativas = pessoas.filter((p) => p.ativo).length;
    const porCargo = new Map<string, number>();
    const cobertas = new Set<string>();
    for (const p of pessoas.filter((x) => x.ativo && !x.dono))
      for (const a of p.acessos) {
        const nomeC = textoDeCargo(cargoPorId(a.cargoId)?.nome || '') || tr('Sem cargo');
        porCargo.set(nomeC, (porCargo.get(nomeC) || 0) + 1);
        if (a.tipo === 'empresa') rede.empresas.find((e) => e.id === a.alvoId)?.unidades.forEach((u) => cobertas.add(u.id));
        else cobertas.add(a.alvoId);
      }
    const semAcesso = pessoas.filter((p) => p.ativo && !p.dono && !p.acessos.length).length;
    const donos = pessoas.filter((p) => p.dono).length;
    return (
      <div className="pg-corpo">
        <KpiGrade min={190}>
          <Kpi icon={UsersRound} destaque rotulo={tr('Pessoas ativas')} valor={ativas} sub={`${tr('{{count}} desativada(s)', { count: pessoas.length - ativas })} · ${tr('{{count}} dono(s)', { count: donos })}`} />
          <Kpi icon={Building2} rotulo={tr('Unidades com equipe')} valor={`${cobertas.size}/${todasUnidades.filter((u) => u.status === 'ativa').length}`} meta={todasUnidades.length ? cobertas.size / Math.max(1, todasUnidades.filter((u) => u.status === 'ativa').length) : null} sub={tr('têm pelo menos uma pessoa')} />
          <Kpi icon={BriefcaseBusiness} rotulo={tr('Cargos em uso')} valor={porCargo.size} sub={tr('{{count}} cargo(s) criados', { count: cargos.length })} />
          <Kpi icon={UserX} tom={semAcesso ? 'alerta' : 'ok'} rotulo={tr('Sem acesso')} valor={semAcesso} sub={semAcesso ? tr('ativas, mas sem unidade') : tr('todo mundo tem onde entrar')} />
        </KpiGrade>
        {porCargo.size > 0 && (
          <Painel icon={BriefcaseBusiness} titulo={tr('Equipe por cargo')} sub={tr('Quantos acessos cada cargo tem na rede')}>
            <Distribuicao partes={[...porCargo.entries()].sort((a, b) => b[1] - a[1]).map(([rotulo, valor], i) => ({ rotulo, valor, tom: (['escuro', 'info', 'roxo', 'ok', 'sol', 'rosa', 'alerta'] as const)[i % 7] }))} />
          </Painel>
        )}
        <div className="pg-barra">
          <label className="pg-busca">
            <Search size={14} aria-hidden />
            <input type="search" placeholder={tr('Buscar entre {{count}} pessoas', { count: pessoas.length })} value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
          <span className="pg-conta">{tr('{{count}} ativas', { count: ativas })}</span>
          {!novaPessoa && (
            <button className="pg-btn is-primario" type="button" onClick={() => setNovaPessoa({ nome: '', email: '', senha: '', acessos: [] })}>
              <UserPlus size={15} /> {tr('Nova pessoa')}
            </button>
          )}
        </div>
        {avisoErro}

        {novaPessoa && (
          <form
            className="pg-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await agir(() => chamarRede('/api/rede/pessoas', 'POST', novaPessoa), tr('Pessoa criada. Passe o e-mail e a senha provisória para ela.'));
              if (ok) {
                setNovaPessoa(null);
                recarregarPessoas();
              }
            }}
          >
            <h3>{tr('Nova pessoa')}</h3>
            <div className="rede-form-grade">
              <label className="rede-campo">
                <span>{tr('Nome')}</span>
                <input className="input" autoFocus value={novaPessoa.nome} onChange={(e) => setNovaPessoa({ ...novaPessoa, nome: e.target.value })} />
              </label>
              <label className="rede-campo rede-campo-2">
                <span>{tr('E-mail de login')}</span>
                <input className="input" type="email" value={novaPessoa.email} onChange={(e) => setNovaPessoa({ ...novaPessoa, email: e.target.value })} />
              </label>
              <label className="rede-campo">
                <span>{tr('Senha provisória')}</span>
                <input className="input mono" value={novaPessoa.senha} placeholder={tr('8+ caracteres, letra e número')} onChange={(e) => setNovaPessoa({ ...novaPessoa, senha: e.target.value })} />
              </label>
            </div>
            <EscolhaDeAcessos empresas={empresasParaAcesso} cargos={cargos} podeEmpresa={rede.dono} valor={novaPessoa.acessos} mudar={(acessos) => setNovaPessoa({ ...novaPessoa, acessos })} />
            <div className="pg-form-acoes">
              <button className="pg-btn" type="button" onClick={() => setNovaPessoa(null)}>
                {tr('Cancelar')}
              </button>
              <button className="pg-btn is-primario" type="submit" disabled={ocupado}>
                {tr('Criar pessoa')}
              </button>
            </div>
          </form>
        )}

        <div className="pg-tabela" role="table" aria-label={tr('Pessoas')}>
          <div className="pg-linha is-cabeca" role="row">
            <span role="columnheader">{tr('Pessoa')}</span>
            <span role="columnheader">{tr('Onde trabalha')}</span>
            <span role="columnheader">{tr('Situação')}</span>
            <span role="columnheader" className="pg-sr">{tr('Ações')}</span>
          </div>
          {lista.map((p) =>
            desligarDe === p.id ? (
              <Desligamento
                key={p.id}
                pessoaId={p.id}
                onCancelar={() => setDesligarDe(null)}
                onFeito={(msg) => {
                  setDesligarDe(null);
                  onToast(msg);
                  recarregarPessoas();
                }}
              />
            ) : acessosDe?.id === p.id ? (
              <form
                key={p.id}
                className="pg-linha-edicao"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await agir(() => chamarRede(`/api/rede/pessoas/${p.id}/acessos`, 'PUT', { acessos: acessosDe.acessos }), tr('Acessos de {{nome}} salvos.', { nome: p.nome }));
                  if (ok) {
                    setAcessosDe(null);
                    recarregarPessoas();
                  }
                }}
              >
                <strong>{tr('Acessos de {{nome}}', { nome: p.nome })}</strong>
                <EscolhaDeAcessos empresas={empresasParaAcesso} cargos={cargos} podeEmpresa={rede.dono} valor={acessosDe.acessos} mudar={(acessos) => setAcessosDe({ id: p.id, acessos })} />
                <div className="pg-form-acoes">
                  <button className="pg-btn" type="button" onClick={() => setAcessosDe(null)}>
                    {tr('Cancelar')}
                  </button>
                  <button className="pg-btn is-primario" type="submit" disabled={ocupado}>
                    {tr('Salvar acessos')}
                  </button>
                </div>
              </form>
            ) : (
              <div key={p.id} className={`pg-linha ${p.ativo ? '' : 'is-apagada'}`} role="row">
                <span role="cell" className="pg-pessoa">
                  <Avatar nome={p.nome} tamanho={38} />
                  <span>
                    <strong>{p.nome}</strong>
                    <small>{p.email}</small>
                  </span>
                </span>
                <span role="cell" className="pg-acessos">
                  {p.dono ? (
                    <span className="pg-mudo">{tr('Toda a rede')}</span>
                  ) : p.acessos.length ? (
                    p.acessos.map((a) => {
                      const c = cargoPorId(a.cargoId);
                      return (
                        <span key={`${a.tipo}:${a.alvoId}`} className="pg-acesso">
                          {c && <IconeCargo icone={c.icone} cor={c.cor} tamanho={18} />}
                          <b>{textoDeCargo(c?.nome || '') || tr('Sem cargo')}</b> <span>{nomeDoAlvo(a)}</span>
                        </span>
                      );
                    })
                  ) : (
                    <span className="pg-mudo">{tr('Sem acesso a nenhuma unidade')}</span>
                  )}
                </span>
                <span role="cell">
                  <span className={`pg-status ${p.dono ? 'is-dono' : p.ativo ? 'is-ok' : ''}`}>{p.dono ? tr('Dono') : p.ativo ? tr('Ativa') : tr('Desativada')}</span>
                </span>
                <span role="cell" className="pg-acoes">
                  {!p.dono && p.editavel && (
                    <>
                      {p.ativo && p.acessos.length > 0 && (
                        <button className="pg-icone" type="button" title={tr('Ver como esta pessoa (só leitura)')} aria-label={tr('Ver como {{nome}}', { nome: p.nome })} disabled={ocupado} onClick={() => iniciarVerComo(p.id).catch((e) => setErro((e as Error).message))}>
                          <Eye size={15} />
                        </button>
                      )}
                      <button className="pg-btn is-quieto" type="button" onClick={() => setAcessosDe({ id: p.id, acessos: p.acessos })}>
                        {tr('Acessos')}
                      </button>
                      {p.ativo ? (
                        <button className="pg-icone" type="button" title={tr('Desligar (passa o que está com ela e tira o acesso)')} aria-label={tr('Desligar {{nome}}', { nome: p.nome })} disabled={ocupado} onClick={() => setDesligarDe(p.id)}>
                          <UserX size={15} />
                        </button>
                      ) : (
                        <button className="pg-icone" type="button" title={tr('Reativar')} aria-label={tr('Reativar {{nome}}', { nome: p.nome })} disabled={ocupado} onClick={async () => (await agir(() => chamarRede(`/api/rede/pessoas/${p.id}/reativar`, 'POST'), tr('{{nome}} foi reativada.', { nome: p.nome }))) && recarregarPessoas()}>
                          <UserCheck size={15} />
                        </button>
                      )}
                    </>
                  )}
                </span>
              </div>
            )
          )}
          {!lista.length && <div className="pg-vazio">{tr('Ninguém com esse nome.')}</div>}
        </div>
      </div>
    );
  }

  // Empresas e unidades
  const unidadesAtivas = rede.empresas.reduce((n, e) => n + e.unidades.filter((u) => u.status === 'ativa').length, 0);
  return (
    <div className="pg-corpo">
      <div className="pg-barra">
        <span className="pg-conta">
          {tr('{{count}} empresas', { count: rede.empresas.length })} · {tr('{{count}} unidades ativas', { count: unidadesAtivas })}
        </span>
        {!novaEmpresa && (
          <button className="pg-btn is-primario" type="button" data-guia="nova-empresa" onClick={() => setNovaEmpresa({ nome: '', segmento: '', cor: CORES[0], pais: rede.empresaAtual?.pais === 'OUTRO' ? 'OUTRO' : 'BR', unidade: { ...unidadeVazia, nome: 'Matriz' } })}>
            <Plus size={15} /> {tr('Nova empresa')}
          </button>
        )}
      </div>
      {avisoErro}

      {novaEmpresa && (
        <form
          className="pg-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await agir(
              () => chamarRede('/api/rede/empresas', 'POST', { nome: novaEmpresa.nome, segmento: novaEmpresa.segmento, cor: novaEmpresa.cor, pais: novaEmpresa.pais, unidade: corpoUnidade(novaEmpresa.unidade) }),
              tr('Empresa criada.')
            );
            if (ok) setNovaEmpresa(null);
          }}
        >
          <h3>{tr('Nova empresa')}</h3>
          <div className="rede-form-grade">
            <label className="rede-campo">
              <span>{tr('Nome da empresa')}</span>
              <input className="input" autoFocus value={novaEmpresa.nome} onChange={(e) => setNovaEmpresa({ ...novaEmpresa, nome: e.target.value })} />
            </label>
            <label className="rede-campo">
              <span>{tr('Segmento')}</span>
              <input className="input" value={novaEmpresa.segmento} placeholder={tr('Ex.: Odontologia')} onChange={(e) => setNovaEmpresa({ ...novaEmpresa, segmento: e.target.value })} />
            </label>
            <div className="rede-campo rede-campo-largo">
              <span>{tr('Cor no mapa')}</span>
              <Cores valor={novaEmpresa.cor} mudar={(cor) => setNovaEmpresa({ ...novaEmpresa, cor })} />
            </div>
            <CampoPais valor={novaEmpresa.pais} mudar={(pais) => setNovaEmpresa({ ...novaEmpresa, pais })} />
          </div>
          <h4>{tr('Primeira unidade')}</h4>
          <CamposUnidade v={novaEmpresa.unidade} set={(u) => setNovaEmpresa({ ...novaEmpresa, unidade: u })} pais={novaEmpresa.pais} />
          <div className="pg-form-acoes">
            <button className="pg-btn" type="button" onClick={() => setNovaEmpresa(null)}>
              {tr('Cancelar')}
            </button>
            <button className="pg-btn is-primario" type="submit" disabled={ocupado}>
              {tr('Criar empresa')}
            </button>
          </div>
        </form>
      )}

      {rede.empresas.map((emp: Empresa) => (
        <section key={emp.id} className="pg-grupo" aria-label={nomePadrao(emp.nome)}>
          {editandoEmpresa?.id === emp.id ? (
            <form
              className="pg-form is-embutido"
              onSubmit={async (e) => {
                e.preventDefault();
                const mudouPais = editandoEmpresa.pais !== (emp.pais === 'OUTRO' ? 'OUTRO' : 'BR');
                const ok = await agir(() => chamarRede(`/api/rede/empresas/${emp.id}`, 'PATCH', editandoEmpresa), tr('Empresa atualizada.'));
                if (ok) setEditandoEmpresa(null);
                // País da empresa aberta mudou: recarrega para todas as telas esconderem ou mostrarem o que é do Brasil.
                if (ok && mudouPais && emp.id === rede.empresaAtual?.id) {
                  await carregarPais(true);
                  window.location.reload();
                }
              }}
            >
              <div className="rede-form-grade">
                <label className="rede-campo">
                  <span>{tr('Nome')}</span>
                  <input className="input" value={editandoEmpresa.nome} onChange={(e) => setEditandoEmpresa({ ...editandoEmpresa, nome: e.target.value })} />
                </label>
                <label className="rede-campo">
                  <span>{tr('Segmento')}</span>
                  <input className="input" value={editandoEmpresa.segmento} onChange={(e) => setEditandoEmpresa({ ...editandoEmpresa, segmento: e.target.value })} />
                </label>
                <div className="rede-campo rede-campo-largo">
                  <span>{tr('Cor no mapa')}</span>
                  <Cores valor={editandoEmpresa.cor} mudar={(cor) => setEditandoEmpresa({ ...editandoEmpresa, cor })} />
                </div>
                <CampoPais valor={editandoEmpresa.pais} mudar={(pais) => setEditandoEmpresa({ ...editandoEmpresa, pais })} />
              </div>
              <div className="pg-form-acoes">
                <button className="pg-btn" type="button" onClick={() => setEditandoEmpresa(null)}>
                  {tr('Cancelar')}
                </button>
                <button className="pg-btn is-primario" type="submit" disabled={ocupado}>
                  {tr('Salvar')}
                </button>
              </div>
            </form>
          ) : (
            <header className="pg-grupo-topo">
              <i className="pg-cor" style={{ background: emp.cor }} aria-hidden />
              <div>
                <h2>{nomePadrao(emp.nome)}</h2>
                <small>
                  {emp.segmento ? `${emp.segmento} · ` : ''}
                  {tr('{{count}} unidades', { count: emp.unidades.length })}
                </small>
              </div>
              <button className="pg-btn is-quieto" type="button" onClick={() => setEditandoEmpresa({ id: emp.id, nome: emp.nome, segmento: emp.segmento, cor: emp.cor, pais: emp.pais === 'OUTRO' ? 'OUTRO' : 'BR' })}>
                <Pencil size={14} /> {tr('Editar')}
              </button>
              <button
                className="pg-btn"
                type="button"
                data-guia="nova-unidade"
                onClick={() => {
                  setNovaUnidadeEm(emp.id);
                  setFormUnidade({ ...unidadeVazia, copiarDe: rede.unidadeAtual?.id || '' });
                }}
              >
                <Plus size={14} /> {tr('Unidade')}
              </button>
            </header>
          )}

          <div className="pg-tabela is-unidades" role="table" aria-label={tr('Unidades de {{empresa}}', { empresa: nomePadrao(emp.nome) })}>
            <div className="pg-linha is-cabeca" role="row">
              <span role="columnheader">{tr('Unidade')}</span>
              <span role="columnheader">{tr('Endereço')}</span>
              <span role="columnheader">{tr('Raio')}</span>
              <span role="columnheader" className="pg-sr">{tr('Ações')}</span>
            </div>
            {emp.unidades.map((u) =>
              editando?.id === u.id ? (
                <form
                  key={u.id}
                  className="pg-linha-edicao"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const ok = await agir(() => chamarRede(`/api/rede/unidades/${u.id}`, 'PATCH', corpoUnidade(editando.v)), tr('Unidade atualizada.'));
                    if (ok) setEditando(null);
                  }}
                >
                  <CamposUnidade v={editando.v} set={(v) => setEditando({ id: u.id, v })} pais={emp.pais === 'OUTRO' ? 'OUTRO' : 'BR'} />
                  <div className="pg-form-acoes">
                    <button className="pg-btn" type="button" onClick={() => setEditando(null)}>
                      {tr('Cancelar')}
                    </button>
                    <button className="pg-btn is-primario" type="submit" disabled={ocupado}>
                      {tr('Salvar')}
                    </button>
                  </div>
                </form>
              ) : (
                <div key={u.id} className={`pg-linha ${u.status === 'arquivada' ? 'is-apagada' : ''}`} role="row">
                  <span role="cell" className="pg-unidade">
                    <strong>{nomePadrao(u.nome)}</strong>
                    {u.principal && <span className="pg-etiqueta" title={tr('O banco de sempre do ZapFlow. O WhatsApp por QR fica nesta unidade.')}>{tr('principal')}</span>}
                    {u.id === rede.unidadeAtual?.id && <span className="pg-etiqueta is-verde">{tr('aberta agora')}</span>}
                    {u.status === 'arquivada' && <span className="pg-etiqueta">{tr('arquivada')}</span>}
                  </span>
                  <span role="cell" className="pg-mudo">
                    {[u.endereco, [u.cidade, u.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ') || tr('Sem endereço')}
                    {u.cep && <span className="mono"> · {u.cep.replace(/^(\d{5})(\d{3})$/, '$1-$2')}</span>}
                  </span>
                  <span role="cell" className="pg-mudo num">{u.raioKm ? `${u.raioKm.toLocaleString('pt-BR')} km` : '—'}</span>
                  <span role="cell" className="pg-acoes">
                    {u.status === 'ativa' && u.id !== rede.unidadeAtual?.id && (
                      <button className="pg-btn is-quieto" type="button" disabled={ocupado} onClick={() => abrirUnidade(u.id).catch((e) => setErro(e.message))}>
                        <LogIn size={14} /> {tr('Entrar')}
                      </button>
                    )}
                    <button
                      className="pg-icone"
                      type="button"
                      aria-label={tr('Editar {{nome}}', { nome: nomePadrao(u.nome) })}
                      title={tr('Editar')}
                      onClick={() => setEditando({ id: u.id, v: { nome: u.nome, cep: u.cep, endereco: u.endereco, cidade: u.cidade, uf: u.uf, raioKm: String(u.raioKm), copiarDe: '' } })}
                    >
                      <Pencil size={15} />
                    </button>
                    <a className="pg-icone" href={`/api/rede/unidades/${u.id}/exportar`} aria-label={tr('Baixar os dados de {{nome}}', { nome: nomePadrao(u.nome) })} title={tr('Baixar o banco desta unidade (backup / LGPD)')}>
                      <Download size={15} />
                    </a>
                    {!u.principal &&
                      (u.status === 'ativa' ? (
                        <button className="pg-icone" type="button" aria-label={tr('Arquivar {{nome}}', { nome: nomePadrao(u.nome) })} title={tr('Arquivar: ninguém entra mais, e nada é apagado')} disabled={ocupado} onClick={() => agir(() => chamarRede(`/api/rede/unidades/${u.id}/arquivar`, 'POST'), tr('{{nome}} arquivada.', { nome: nomePadrao(u.nome) }))}>
                          <Archive size={15} />
                        </button>
                      ) : (
                        <button className="pg-icone" type="button" aria-label={tr('Reativar {{nome}}', { nome: nomePadrao(u.nome) })} title={tr('Reativar')} disabled={ocupado} onClick={() => agir(() => chamarRede(`/api/rede/unidades/${u.id}/reativar`, 'POST'), tr('{{nome}} reativada.', { nome: nomePadrao(u.nome) }))}>
                          <ArchiveRestore size={15} />
                        </button>
                      ))}
                  </span>
                </div>
              )
            )}
          </div>

          {novaUnidadeEm === emp.id && (
            <form
              className="pg-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const ativasAntes = emp.unidades.filter((u) => u.status === 'ativa');
                const ok = await agir(() => chamarRede('/api/rede/unidades', 'POST', { empresaId: emp.id, ...corpoUnidade(formUnidade), copiarDe: formUnidade.copiarDe || undefined }), tr('Unidade criada.'));
                if (ok) setNovaUnidadeEm('');
                // 2ª unidade: o assistente mostra o que vira padrão da empresa (R2).
                if (ok && ativasAntes.length === 1) setAssistente({ empresaId: emp.id, empresaNome: emp.nome, origemId: formUnidade.copiarDe || ativasAntes[0].id });
              }}
            >
              <h3>{tr('Nova unidade em {{empresa}}', { empresa: nomePadrao(emp.nome) })}</h3>
              <CamposUnidade v={formUnidade} set={setFormUnidade} unidades={todasUnidades.filter((u) => u.status === 'ativa')} comCopia pais={emp.pais === 'OUTRO' ? 'OUTRO' : 'BR'} />
              <div className="pg-form-acoes">
                <button className="pg-btn" type="button" onClick={() => setNovaUnidadeEm('')}>
                  {tr('Cancelar')}
                </button>
                <button className="pg-btn is-primario" type="submit" disabled={ocupado}>
                  {tr('Criar unidade')}
                </button>
              </div>
            </form>
          )}
        </section>
      ))}
      {assistente && (
        <AssistentePadroes
          empresaId={assistente.empresaId}
          empresaNome={assistente.empresaNome}
          origemId={assistente.origemId}
          fechar={() => setAssistente(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
}

function Cores({ valor, mudar }: { valor: string; mudar: (c: string) => void }) {
  return (
    <div className="rede-cores" role="radiogroup" aria-label={tr('Cor')}>
      {CORES.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={valor === c} aria-label={c} className={`rede-cor ${valor === c ? 'on' : ''}`} style={{ background: c }} onClick={() => mudar(c)} />
      ))}
    </div>
  );
}

function EscolhaDeAcessos({
  empresas,
  cargos,
  podeEmpresa,
  valor,
  mudar,
}: {
  empresas: Empresa[];
  cargos: Cargo[];
  podeEmpresa: boolean;
  valor: Acesso[];
  mudar: (v: Acesso[]) => void;
}) {
  const achar = (tipo: Acesso['tipo'], id: string) => valor.find((a) => a.tipo === tipo && a.alvoId === id);
  // Cada empresa só oferece os cargos da rede e os dela.
  const empresaDe = (tipo: Acesso['tipo'], id: string) => (tipo === 'empresa' ? id : empresas.find((e) => e.unidades.some((u) => u.id === id))?.id);
  const cargosDe = (tipo: Acesso['tipo'], id: string) => cargos.filter((c) => !c.empresaId || c.empresaId === empresaDe(tipo, id));
  const alternar = (tipo: Acesso['tipo'], id: string) =>
    mudar(achar(tipo, id) ? valor.filter((a) => !(a.tipo === tipo && a.alvoId === id)) : [...valor, { tipo, alvoId: id, cargoId: cargosDe(tipo, id)[0]?.id || null }]);
  const trocarCargo = (tipo: Acesso['tipo'], id: string, cargoId: string) => mudar(valor.map((a) => (a.tipo === tipo && a.alvoId === id ? { ...a, cargoId } : a)));
  const escolhaDeCargo = (tipo: Acesso['tipo'], id: string, nome: string) => {
    const a = achar(tipo, id);
    if (!a) return null;
    return (
      <select className="input rede-cargo-select" aria-label={tr('Cargo em {{nome}}', { nome })} value={a.cargoId || ''} onChange={(e) => trocarCargo(tipo, id, e.target.value)}>
        {!a.cargoId && <option value="">{tr('Escolha o cargo')}</option>}
        {cargosDe(tipo, id).map((c) => (
          <option key={c.id} value={c.id}>
            {textoDeCargo(c.nome)}
            {c.empresaId ? ` · ${tr('desta empresa')}` : ''}
          </option>
        ))}
      </select>
    );
  };
  return (
    <fieldset className="rede-acessos">
      <legend>{tr('Onde trabalha e com qual cargo')}</legend>
      {empresas.map((e) => (
        <div key={e.id} className="rede-acessos-empresa">
          {podeEmpresa ? (
            <div className="rede-acesso-linha">
              <label className="rede-check">
                <input type="checkbox" checked={Boolean(achar('empresa', e.id))} onChange={() => alternar('empresa', e.id)} />
                <span>
                  <strong>{nomePadrao(e.nome)}</strong> · {tr('todas as unidades, inclusive as que forem criadas depois')}
                </span>
              </label>
              {escolhaDeCargo('empresa', e.id, nomePadrao(e.nome))}
            </div>
          ) : (
            <strong className="rede-acessos-titulo">{nomePadrao(e.nome)}</strong>
          )}
          {!achar('empresa', e.id) && (
            <div className="rede-acessos-unidades">
              {e.unidades
                .filter((u) => u.status === 'ativa')
                .map((u) => (
                  <div key={u.id} className="rede-acesso-linha">
                    <label className="rede-check">
                      <input type="checkbox" checked={Boolean(achar('unidade', u.id))} onChange={() => alternar('unidade', u.id)} />
                      <span>{nomePadrao(u.nome)}</span>
                    </label>
                    {escolhaDeCargo('unidade', u.id, nomePadrao(u.nome))}
                  </div>
                ))}
            </div>
          )}
        </div>
      ))}
    </fieldset>
  );
}
