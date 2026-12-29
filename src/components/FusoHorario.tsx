// Fuso horário da unidade: vale para os horários das conversas, a agenda, o financeiro e as respostas automáticas.
import { useEffect, useState } from 'react';
import { chamar } from '../lib/processos';
import { definirFuso } from '../lib/fuso';
import { tr } from '../i18n';

// Alguns navegadores ainda listam o nome antigo de Kyiv.
const FUSOS = [...new Set(Intl.supportedValuesOf('timeZone').map((z) => (z === 'Europe/Kiev' ? 'Europe/Kyiv' : z)).concat('UTC'))].sort();

export function FusoHorario({ onToast }: { onToast: (m: string) => void }) {
  const [salvo, setSalvo] = useState('');
  const [fuso, setFuso] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    // Quem não pode mexer nas configurações recebe recusa: o cartão simplesmente não aparece.
    chamar<{ timezone: string }>('/api/settings/timezone').then(
      (x) => {
        setSalvo(x.timezone);
        setFuso(x.timezone);
      },
      () => {}
    );
  }, []);

  if (!salvo) return null;

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setOcupado(true);
    setErro('');
    try {
      const x = await chamar<{ timezone: string }>('/api/settings/timezone', { method: 'POST', body: { timezone: fuso } });
      setSalvo(x.timezone);
      definirFuso(x.timezone);
      onToast(tr('Fuso horário salvo'));
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Não deu para salvar.'));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <form className="au-card" onSubmit={salvar}>
      <fieldset className="au-grade" disabled={ocupado}>
        <label className="au-largo">
          <span>{tr('Fuso horário')}</span>
          <select className="input" value={fuso} onChange={(e) => setFuso(e.target.value)}>
            {(FUSOS.includes(fuso) ? FUSOS : [fuso, ...FUSOS]).map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      <div className="pg-form-acoes">
        <button className="pg-btn is-primario" type="submit" disabled={fuso === salvo || ocupado}>
          {tr('Salvar')}
        </button>
      </div>
    </form>
  );
}
