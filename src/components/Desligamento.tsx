// Desligar uma pessoa (R14). Abre na linha dela em Pessoas: mostra o que está na mão dela em
// cada unidade (carteira, conversas, processos) e pede para quem vai cada coisa. Só desliga
// quando tudo tem destino; o acesso cai na hora e o histórico fica guardado.
import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, MessageCircle, UsersRound } from 'lucide-react';
import { chamarRede } from '../lib/rede';
import { nomePadrao } from '../lib/nomes-padrao';
import { tr } from '../i18n';

type Destino = { id: string; nome: string };
type Tipo = 'carteira' | 'conversas' | 'processos';
type Un = { id: string; nome: string; carteira: number; conversas: number; processos: number; podeMexer: boolean; destinos: Record<Tipo, Destino[]> };
type Resumo = { pessoa: { id: string; nome: string }; unidades: Un[]; total: number };
type Escolhas = Record<string, Partial<Record<Tipo, string>>>;

const TIPOS: { id: Tipo; icone: React.ReactNode; qtd: (n: number) => string; varios: string }[] = [
  { id: 'carteira', icone: <UsersRound size={14} />, qtd: (count) => tr('{{count}} clientes na carteira', { count }), varios: tr('clientes na carteira') },
  { id: 'conversas', icone: <MessageCircle size={14} />, qtd: (count) => tr('{{count}} conversas em aberto', { count }), varios: tr('conversas em aberto') },
  { id: 'processos', icone: <ClipboardList size={14} />, qtd: (count) => tr('{{count}} processos e etapas', { count }), varios: tr('processos e etapas') },
];

/** O número em negrito dentro da frase já traduzida. */
function comNumero(texto: string, n: number) {
  const i = texto.indexOf(String(n));
  if (i < 0) return texto;
  return (
    <>
      {texto.slice(0, i)}
      <b className="num">{n}</b>
      {texto.slice(i + String(n).length)}
    </>
  );
}

export function Desligamento({ pessoaId, onFeito, onCancelar }: { pessoaId: string; onFeito: (msg: string) => void; onCancelar: () => void }) {
  const [r, setR] = useState<Resumo | null>(null);
  const [erro, setErro] = useState('');
  const [esc, setEsc] = useState<Escolhas>({});
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    fetch(`/api/rede/pessoas/${pessoaId}/desligamento`)
      .then(async (x) => {
        const j = await x.json();
        if (!x.ok) throw new Error(j.error || tr('Falha ao carregar.'));
        setR(j);
      })
      .catch((e) => setErro(e instanceof Error ? e.message : tr('Falha ao carregar.')));
  }, [pessoaId]);

  // "Passar tudo para": quem pode receber alguma coisa em alguma unidade.
  const todos = useMemo(() => {
    const m = new Map<string, string>();
    for (const u of r?.unidades || []) for (const t of TIPOS) for (const d of u.destinos[t.id]) m.set(d.id, d.nome);
    return [...m].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome));
  }, [r]);
  const passarTudo = (id: string) => {
    if (!r || !id) return;
    const novo: Escolhas = {};
    for (const u of r.unidades) {
      novo[u.id] = {};
      for (const t of TIPOS) if (u[t.id] && u.destinos[t.id].some((d) => d.id === id)) novo[u.id][t.id] = id;
    }
    setEsc(novo);
  };

  if (!r) return <div className="pg-linha-edicao">{erro ? <p className="proposal-error" role="alert">{erro}</p> : <span className="pg-mudo">{tr('Vendo o que está com essa pessoa…')}</span>}</div>;
  const nome = r.pessoa.nome.split(' ')[0];
  const bloqueada = r.unidades.find((u) => !u.podeMexer);
  const faltando = r.unidades.some((u) => TIPOS.some((t) => u[t.id] && !esc[u.id]?.[t.id]));
  const pronto = !bloqueada && !faltando && motivo.trim().length >= 3;

  const desligar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!pronto) return;
    setOcupado(true);
    setErro('');
    try {
      const out = await chamarRede<{ feito: { carteira: number; conversas: number; processos: number }[] }>(`/api/rede/pessoas/${pessoaId}/desligar`, 'POST', { destinos: esc, motivo: motivo.trim() });
      const soma = (k: Tipo) => out.feito.reduce((s, f) => s + f[k], 0);
      const partes = [
        soma('carteira') && tr('{{count}} cliente(s)', { count: soma('carteira') }),
        soma('conversas') && tr('{{count}} conversa(s)', { count: soma('conversas') }),
        soma('processos') && tr('{{count}} processo(s)/etapa(s)', { count: soma('processos') }),
      ].filter(Boolean);
      onFeito(
        partes.length
          ? tr('{{nome}} foi desligada. Passou: {{itens}}. O histórico fica guardado.', { nome: r.pessoa.nome, itens: partes.join(', ') })
          : tr('{{nome}} foi desligada. O histórico fica guardado.', { nome: r.pessoa.nome }),
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Não deu para desligar.'));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <form className="pg-linha-edicao dsl" onSubmit={desligar}>
      <div className="dsl-cab">
        <strong>{tr('Desligar {{nome}}', { nome: r.pessoa.nome })}</strong>
        <small>{r.total ? tr('Antes de o acesso cair, o que está com {{nome}} precisa ir para alguém.', { nome }) : tr('Nada está na mão de {{nome}}. O acesso cai na hora e o histórico fica guardado.', { nome })}</small>
      </div>

      {r.unidades.length > 0 && (
        <>
          {todos.length > 1 && (
            <label className="dsl-tudo">
              <span>{tr('Passar tudo para')}</span>
              <select className="input" defaultValue="" onChange={(e) => passarTudo(e.target.value)}>
                <option value="">{tr('escolher por item…')}</option>
                {todos.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          {r.unidades.map((u) => (
            <section key={u.id} className="dsl-un">
              <h4>{nomePadrao(u.nome)}</h4>
              {!u.podeMexer ? (
                <p className="dsl-aviso">{tr('Você não gerencia esta unidade. Só o dono pode passar o que está aqui.')}</p>
              ) : (
                TIPOS.filter((t) => u[t.id]).map((t) => (
                  <label key={t.id} className="dsl-item">
                    <span className="dsl-qtd">
                      {t.icone}
                      {comNumero(t.qtd(u[t.id]), u[t.id])}
                    </span>
                    <select
                      className="input"
                      aria-label={tr('Para quem vão {{itens}} em {{unidade}}', { itens: t.varios, unidade: nomePadrao(u.nome) })}
                      value={esc[u.id]?.[t.id] || ''}
                      onChange={(e) => setEsc({ ...esc, [u.id]: { ...esc[u.id], [t.id]: e.target.value } })}
                    >
                      <option value="">{tr('para quem?')}</option>
                      {t.id === 'conversas' && <option value="fila">{tr('Voltar para a fila')}</option>}
                      {u.destinos[t.id].map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                ))
              )}
            </section>
          ))}
        </>
      )}

      <label className="dsl-motivo">
        <span>{tr('Motivo')}</span>
        <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={tr('Ex.: pediu demissão')} maxLength={500} />
      </label>
      {erro && (
        <p className="proposal-error" role="alert">
          {erro}
        </p>
      )}
      <div className="pg-form-acoes">
        <button className="pg-btn" type="button" onClick={onCancelar}>
          {tr('Cancelar')}
        </button>
        <button className="pg-btn is-perigo" type="submit" disabled={!pronto || ocupado} title={bloqueada ? tr('Há coisas numa unidade que você não gerencia') : faltando ? tr('Escolha para quem vai cada coisa') : motivo.trim().length < 3 ? tr('Diga o motivo') : undefined}>
          {tr('Desligar e tirar o acesso')}
        </button>
      </div>
    </form>
  );
}
