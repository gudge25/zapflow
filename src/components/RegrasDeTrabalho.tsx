// Regras de trabalho (V2): cada decisão "depende" é um ajuste. A empresa define o padrão e pode travar; a unidade ajusta o resto.
import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Lock, LockOpen, RotateCcw, Store } from 'lucide-react';
import { chamar } from '../lib/processos';
import { Trans } from 'react-i18next';
import { tr } from '../i18n';

type Ajuste = {
  chave: string;
  nome: string;
  grupo: string;
  tipo: 'numero' | 'sim_nao';
  unidadeMedida: string | null;
  min: number | null;
  max: number | null;
  padrao: number | boolean;
  empresa: number | boolean | null;
  travado: boolean;
  unidade: number | boolean | null;
  valor: number | boolean;
  origem: 'padrao' | 'empresa' | 'unidade';
};
type Resposta = { ajustes: Ajuste[]; podeEmpresa: boolean; empresaNaCentral?: boolean };

// Nome, grupo e unidade de medida vêm do servidor em português (lista fixa): traduzidos na tela.
const mostra = (a: Ajuste, v: number | boolean | null) => (v === null ? '—' : a.tipo === 'sim_nao' ? (v ? tr('Sim') : tr('Não')) : `${v}${a.unidadeMedida ? ` ${tr(a.unidadeMedida)}` : ''}`);
const ORIGEM = { padrao: tr('padrão do ZapFlow'), empresa: tr('definido pela empresa'), unidade: tr('ajustado nesta unidade') };

export function RegrasDeTrabalho({ onToast }: { onToast?: (m: string) => void }) {
  const [r, setR] = useState<Resposta | null>(null);
  const [erro, setErro] = useState('');
  const [camada, setCamada] = useState<'unidade' | 'empresa'>('unidade');

  const carregar = useCallback(async () => {
    try {
      setR(await chamar<Resposta>('/api/ajustes'));
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Falha ao carregar.'));
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const salvar = async (url: string, body: unknown, ok: string) => {
    setErro('');
    try {
      setR(await chamar<Resposta>(url, { method: 'PATCH', body }));
      onToast?.(ok);
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Não foi possível salvar.'));
    }
  };
  const naUnidade = (a: Ajuste, v: number | boolean | null) => salvar('/api/ajustes', { [a.chave]: v }, v === null ? tr('Voltou a seguir o padrão.') : tr('Ajuste da unidade salvo.'));
  const naEmpresa = (a: Ajuste, valor: number | boolean | null, travado: boolean) => salvar('/api/ajustes/empresa', { [a.chave]: { valor, travado } }, tr('Padrão da empresa salvo.'));

  if (!r) return <p className="cab-vazio">{erro || tr('Carregando…')}</p>;
  const grupos = [...new Set(r.ajustes.map((a) => a.grupo))];

  return (
    <div className="rdt">
      <div className="cab-cabeca">
        <p className="prc-explica">
          <Trans i18nKey="Cada decisão do dia a dia tem um ajuste. <strong>A empresa</strong> define o padrão e pode <strong>travar</strong> (vale igual em todas as unidades). <strong>A unidade</strong> ajusta o que não está travado." components={{ strong: <strong /> }} />
        </p>
        {r.empresaNaCentral ? (
          <div className="rdt-central">
            <Building2 size={15} aria-hidden />
            <span>{tr('O padrão da empresa e as travas ficam na')} <strong>{tr('Central › Regras')}</strong>{tr(', porque a empresa tem mais de uma unidade.')}</span>
            {r.podeEmpresa && (
              <button type="button" className="btn rdt-mini" onClick={() => { sessionStorage.setItem('zf-central-aba', 'regras'); window.dispatchEvent(new Event('zapflow:abrir-central')); }}>
                {tr('Abrir na Central')}
              </button>
            )}
          </div>
        ) : r.podeEmpresa && (
          <div className="segmentado" role="tablist" aria-label={tr('Camada')}>
            <button type="button" role="tab" aria-selected={camada === 'unidade'} className={camada === 'unidade' ? 'active' : ''} onClick={() => setCamada('unidade')}><Store size={14} /> {tr('Esta unidade')}</button>
            <button type="button" role="tab" aria-selected={camada === 'empresa'} className={camada === 'empresa' ? 'active' : ''} onClick={() => setCamada('empresa')}><Building2 size={14} /> {tr('Padrão da empresa')}</button>
          </div>
        )}
      </div>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {grupos.map((g) => (
        <section key={g} className="cab-bloco">
          <h3>{tr(g)}</h3>
          <ul className="rdt-lista">
            {r.ajustes.filter((a) => a.grupo === g).map((a) => {
              const travadoAqui = camada === 'unidade' && a.travado;
              const atual = camada === 'empresa' ? a.empresa ?? a.padrao : a.valor;
              const mudar = (v: number | boolean) => (camada === 'empresa' ? naEmpresa(a, v, a.travado) : naUnidade(a, v));
              return (
                <li key={a.chave} className={travadoAqui ? 'travado' : ''}>
                  <div className="rdt-texto">
                    <strong>{tr(a.nome)}</strong>
                    <small>
                      {camada === 'unidade'
                        ? `${tr('Vale: {{valor}}', { valor: mostra(a, a.valor) })} · ${ORIGEM[a.origem]}`
                        : `${tr('Padrão do ZapFlow: {{valor}}', { valor: mostra(a, a.padrao) })}${a.empresa !== null ? ` · ${tr('empresa: {{valor}}', { valor: mostra(a, a.empresa) })}` : ''}`}
                    </small>
                  </div>
                  <div className="rdt-controle">
                    {a.tipo === 'sim_nao' ? (
                      <label className="pp-check">
                        <input type="checkbox" disabled={travadoAqui} checked={Boolean(atual)} onChange={(e) => mudar(e.target.checked)} aria-label={tr(a.nome)} />
                        {atual ? tr('Sim') : tr('Não')}
                      </label>
                    ) : (
                      <input
                        key={`${camada}-${String(atual)}`}
                        className="input rdt-num"
                        type="number"
                        disabled={travadoAqui}
                        min={a.min ?? undefined}
                        max={a.max ?? undefined}
                        defaultValue={Number(atual)}
                        aria-label={tr(a.nome)}
                        onBlur={(e) => Number(e.target.value) !== Number(atual) && mudar(Number(e.target.value))}
                      />
                    )}
                    {travadoAqui && <span className="rdt-trava" title={tr('A empresa travou este ajuste')}><Lock size={13} /> {tr('travado pela empresa')}</span>}
                    {camada === 'unidade' && !a.travado && a.origem === 'unidade' && (
                      <button type="button" className="btn btn-quieto rdt-mini" onClick={() => naUnidade(a, null)} title={tr('Voltar a seguir o padrão')}><RotateCcw size={13} /> {tr('padrão')}</button>
                    )}
                    {camada === 'empresa' && (
                      <button
                        type="button"
                        className={`btn rdt-mini${a.travado ? ' btn-acao' : ''}`}
                        onClick={() => naEmpresa(a, a.empresa ?? a.valor, !a.travado)}
                        title={a.travado ? tr('Destravar: as unidades voltam a poder ajustar') : tr('Travar: vale igual em todas as unidades')}
                      >
                        {a.travado ? <><Lock size={13} /> {tr('Travado')}</> : <><LockOpen size={13} /> {tr('Travar')}</>}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
