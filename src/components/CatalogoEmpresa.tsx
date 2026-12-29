// Central › Empresa › Catálogo (R19): o catálogo da empresa e o preço em cada unidade.
// Mesmo desenho das Conexões: uma tabela item × unidade. A empresa escolhe se as unidades podem
// ter preço próprio; nome e descrição são sempre da empresa.
import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Pencil, Plus, Store, Upload } from 'lucide-react';
import { chamar } from '../lib/processos';
import { Trans } from 'react-i18next';
import { tr } from '../i18n';

type Empresa = { id: string; nome: string; cor: string; unidades: number };
type Item = { id: string; nome: string; categoria: string; tipo: string; preco: number; descricao: string; ativo: boolean; unidades: Record<string, { preco: number; proprio: boolean }> };
type Un = { id: string; nome: string; produtosProprios: number; precoProprioLiberado: boolean };
type Visao = { itens: Item[]; unidades: Un[] };
type Regra = { chave: string; empresa: unknown; travado: boolean };
type Form = { id?: string; nome: string; categoria: string; preco: string; tipo: string; descricao: string };

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const vazio: Form = { nome: '', categoria: '', preco: '', tipo: 'service', descricao: '' };

export function CatalogoEmpresa({ onToast }: { onToast: (m: string) => void }) {
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [empresa, setEmpresa] = useState('');
  const [visao, setVisao] = useState<Visao | null>(null);
  const [liberado, setLiberado] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [origem, setOrigem] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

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
      const [v, r] = await Promise.all([chamar<Visao>(`/api/rede/catalogo/${empresa}`), chamar<{ ajustes: Regra[] }>(`/api/rede/regras/${empresa}`)]);
      setVisao(v);
      setLiberado(r.ajustes.find((a) => a.chave === 'catalogo.preco_proprio')?.empresa === true);
      setErro('');
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Falha ao carregar.'));
    }
  }, [empresa]);
  useEffect(() => {
    setVisao(null);
    setForm(null);
    void carregar();
  }, [carregar]);

  const agir = async (fn: () => Promise<unknown>, ok: string) => {
    setOcupado(true);
    setErro('');
    try {
      await fn();
      onToast(ok);
      await carregar();
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Não deu certo.'));
      return false;
    } finally {
      setOcupado(false);
    }
  };
  const mudarRegra = (v: boolean) =>
    agir(
      () => chamar(`/api/rede/regras/${empresa}`, { method: 'PATCH', body: { 'catalogo.preco_proprio': { valor: v, travado: true } } }),
      v ? tr('As unidades podem pôr o preço delas nos itens da empresa.') : tr('Todas as unidades usam o preço da empresa.')
    );
  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!form) return;
    const corpo = { nome: form.nome, categoria: form.categoria || 'Geral', preco: form.preco.replace(/\./g, '').replace(',', '.'), tipo: form.tipo, descricao: form.descricao };
    const feito = await agir(
      () => (form.id ? chamar(`/api/rede/catalogo/${empresa}/${form.id}`, { method: 'PATCH', body: corpo }) : chamar(`/api/rede/catalogo/${empresa}`, { method: 'POST', body: corpo })),
      form.id ? tr('Item salvo. As unidades já receberam.') : tr('Item criado em todas as unidades.')
    );
    if (feito) setForm(null);
  };

  if (!empresas) return <p className="cab-vazio">{erro || tr('Carregando…')}</p>;
  if (!empresas.length) return <p className="cab-vazio">{tr('Você não cuida do catálogo de nenhuma empresa. Quem cuida é o dono ou o gestor da empresa.')}</p>;
  const emp = empresas.find((e) => e.id === empresa);
  const ativos = visao?.itens.filter((i) => i.ativo) || [];
  const proprios = ativos.reduce((n, i) => n + Object.values(i.unidades).filter((u) => u.proprio).length, 0);
  const comProprios = (visao?.unidades || []).filter((u) => u.produtosProprios > 0);

  const linhaForm = (
    <tr className="ce-form-linha">
      <td colSpan={3 + (visao?.unidades.length || 0)}>
        <form className="ce-form" onSubmit={salvar}>
          <input className="input" aria-label={tr('Nome do item')} placeholder={tr('Nome do item')} value={form?.nome || ''} onChange={(e) => setForm({ ...form!, nome: e.target.value })} autoFocus maxLength={120} />
          <input className="input" aria-label={tr('Categoria')} placeholder={tr('Categoria')} value={form?.categoria || ''} onChange={(e) => setForm({ ...form!, categoria: e.target.value })} maxLength={60} />
          <input className="input num" aria-label={tr('Preço da empresa')} placeholder={tr('Preço (R$)')} inputMode="decimal" value={form?.preco || ''} onChange={(e) => setForm({ ...form!, preco: e.target.value })} />
          <select className="input" aria-label={tr('Tipo')} value={form?.tipo || 'service'} onChange={(e) => setForm({ ...form!, tipo: e.target.value })}>
            <option value="service">{tr('Serviço')}</option>
            <option value="physical">{tr('Produto')}</option>
            <option value="digital">{tr('Digital')}</option>
          </select>
          <input className="input ce-desc" aria-label={tr('Descrição')} placeholder={tr('Descrição (vai para propostas e para a IA)')} value={form?.descricao || ''} onChange={(e) => setForm({ ...form!, descricao: e.target.value })} maxLength={2000} />
          <span className="ce-form-acoes">
            <button type="button" className="pg-btn" onClick={() => setForm(null)}>
              {tr('Cancelar')}
            </button>
            <button type="submit" className="pg-btn is-primario" disabled={ocupado}>
              {form?.id ? tr('Salvar') : tr('Criar em todas')}
            </button>
          </span>
        </form>
      </td>
    </tr>
  );

  return (
    <div className="rge pz ce">
      <div className="rge-topo">
        {empresas.length > 1 && (
          <div className="rge-empresas" role="tablist" aria-label={tr('Empresa')}>
            {empresas.map((e) => (
              <button key={e.id} type="button" role="tab" aria-selected={e.id === empresa} className={e.id === empresa ? 'active' : ''} onClick={() => setEmpresa(e.id)}>
                <i style={{ background: e.cor }} aria-hidden /> {e.nome} <small>{tr('{{count}} unidades', { count: e.unidades })}</small>
              </button>
            ))}
          </div>
        )}
        <div className="pz-acoes">
          <span className="pz-resumo">
            <Trans i18nKey="<b>{{count}}</b> itens da empresa nas {{unidades}} unidades" count={ativos.length} values={{ unidades: emp?.unidades ?? 0 }} components={{ b: <b className="num" /> }} />
            {liberado ? (
              <>
                {' '}
                · <b className="num">{proprios}</b> {tr('com preço próprio')}
              </>
            ) : null}
          </span>
          {comProprios.length > 0 && (
            <span className="ce-trazer">
              <select className="input" aria-label={tr('Unidade de onde trazer os produtos')} value={origem} onChange={(e) => setOrigem(e.target.value)}>
                <option value="">{tr('Trazer os produtos de…')}</option>
                {comProprios.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nome} ({u.produtosProprios})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn"
                disabled={!origem || ocupado}
                onClick={async () => (await agir(() => chamar(`/api/rede/catalogo/${empresa}/trazer`, { method: 'POST', body: { unidadeId: origem } }), tr('Produtos trazidos para o catálogo da empresa.'))) && setOrigem('')}
              >
                <Upload size={14} /> {tr('Trazer')}
              </button>
            </span>
          )}
        </div>
      </div>

      <div className="ce-regra" role="radiogroup" aria-label={tr('Preço nas unidades')}>
        <span>{tr('Preço nas unidades')}</span>
        <button type="button" role="radio" aria-checked={!liberado} className={!liberado ? 'is-on' : ''} disabled={ocupado} onClick={() => liberado && mudarRegra(false)}>
          <Building2 size={13} /> {tr('Só o da empresa')}
        </button>
        <button type="button" role="radio" aria-checked={liberado} className={liberado ? 'is-on' : ''} disabled={ocupado} onClick={() => !liberado && mudarRegra(true)}>
          <Store size={13} /> {tr('Cada unidade pode ter o seu')}
        </button>
        <small>{tr('Nome, categoria e descrição são sempre da empresa. Estoque e custo continuam de cada unidade.')}</small>
      </div>
      {erro && (
        <p className="proposal-error" role="alert">
          {erro}
        </p>
      )}

      {!visao ? (
        <p className="cab-vazio">{tr('Carregando…')}</p>
      ) : (
        <section className="pz-mapa" aria-label={tr('Preço de cada item em cada unidade')}>
          <table>
            <thead>
              <tr>
                <th>{tr('Item')}</th>
                <th>{tr('Preço da empresa')}</th>
                {visao.unidades.map((u) => (
                  <th key={u.id}>{u.nome}</th>
                ))}
                <th aria-label={tr('Ações')} />
              </tr>
            </thead>
            <tbody>
              {visao.itens.map((i) =>
                form?.id === i.id ? (
                  <React.Fragment key={i.id}>{linhaForm}</React.Fragment>
                ) : (
                  <tr key={i.id} className={i.ativo ? '' : 'ce-inativo'}>
                    <th scope="row">
                      <span className="ce-item">
                        <strong>{i.nome}</strong>
                        <small>
                          {i.categoria}
                          {i.ativo ? '' : ` · ${tr('desativado')}`}
                        </small>
                      </span>
                    </th>
                    <td>
                      <b className="num">{brl(i.preco)}</b>
                    </td>
                    {visao.unidades.map((u) => {
                      const p = i.unidades[u.id];
                      return (
                        <td key={u.id}>
                          {!p ? (
                            <span className="pz-sem">—</span>
                          ) : p.proprio ? (
                            <span className="pz-uso" title={tr('Preço próprio desta unidade')}>
                              <Store size={12} aria-hidden /> <span className="num">{brl(p.preco)}</span>
                            </span>
                          ) : (
                            <span className="pz-uso is-padrao" title={tr('Usa o preço da empresa')}>
                              <Building2 size={12} aria-hidden /> {tr('da empresa')}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="pz-trava-cel">
                      <span className="ce-acoes">
                        {i.ativo && (
                          <button type="button" className="pg-icone" aria-label={tr('Editar {{nome}}', { nome: i.nome })} onClick={() => setForm({ id: i.id, nome: i.nome, categoria: i.categoria, preco: String(i.preco).replace('.', ','), tipo: i.tipo, descricao: i.descricao })}>
                            <Pencil size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="pg-btn is-quieto"
                          disabled={ocupado}
                          onClick={() => agir(() => chamar(`/api/rede/catalogo/${empresa}/${i.id}`, { method: 'PATCH', body: { ativo: !i.ativo } }), i.ativo ? tr('{{nome}} saiu das unidades.', { nome: i.nome }) : tr('{{nome}} voltou para as unidades.', { nome: i.nome }))}
                        >
                          {i.ativo ? tr('Desativar') : tr('Reativar')}
                        </button>
                      </span>
                    </td>
                  </tr>
                )
              )}
              {form && !form.id ? linhaForm : null}
              {!visao.itens.length && !form && (
                <tr>
                  <td colSpan={3 + visao.unidades.length} className="pz-sem">
                    {tr('Nenhum item ainda. Crie um ou traga os produtos de uma unidade.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {!form && (
            <button type="button" className="pg-btn is-quieto ce-novo" onClick={() => setForm({ ...vazio })}>
              <Plus size={14} /> {tr('Novo item da empresa')}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
