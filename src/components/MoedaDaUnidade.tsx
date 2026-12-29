// Moeda exibida: troca o símbolo nas telas e nos textos. Não converte valores.
import { useEffect, useState } from 'react';
import { chamar } from '../lib/processos';
import { definirMoeda, MOEDAS } from '../lib/moeda';
import { tr } from '../i18n';

export function MoedaDaUnidade() {
  const [salva, setSalva] = useState('');
  const [moeda, setMoeda] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    // Sem permissão de configurações, o cartão não aparece.
    chamar<{ currency: string }>('/api/settings/currency').then(
      (x) => {
        setSalva(x.currency);
        setMoeda(x.currency);
      },
      () => {}
    );
  }, []);

  if (!salva) return null;

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setOcupado(true);
    setErro('');
    try {
      const x = await chamar<{ currency: string }>('/api/settings/currency', { method: 'POST', body: { currency: moeda } });
      definirMoeda(x.currency);
      // Recarrega para todas as telas e rótulos já montados usarem o novo símbolo.
      window.location.reload();
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Não deu para salvar.'));
      setOcupado(false);
    }
  };

  return (
    <form className="au-card" onSubmit={salvar}>
      <fieldset className="au-grade" disabled={ocupado}>
        <label className="au-largo">
          <span>{tr('Moeda')}</span>
          <select className="input au-moeda" value={moeda} onChange={(e) => setMoeda(e.target.value)}>
            {MOEDAS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <small>{tr('Muda só o símbolo: os valores não são convertidos.')}</small>
        </label>
      </fieldset>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      <div className="pg-form-acoes">
        <button className="pg-btn is-primario" type="submit" disabled={moeda === salva || ocupado}>
          {tr('Salvar')}
        </button>
      </div>
    </form>
  );
}
