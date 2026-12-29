// Configurações › Esta unidade (R5): o gestor da unidade cuida do endereço, da área atendida e da
// meta do mês. O nome só o dono muda. Quem não gerencia a equipe vê, sem poder mudar (e sem a meta).
import { useEffect, useState } from 'react';
import { CalendarClock, MapPin, MessageSquare, Plug, Scale, Target } from 'lucide-react';
import { chamar } from '../lib/processos';
import { buscarCep, digitosDoCep, mascaraCep } from '../lib/cep';
import { nomePadrao } from '../lib/nomes-padrao';
import { tr } from '../i18n';
import { carregarPais, useNoBrasil } from '../lib/pais';
import { FusoHorario } from './FusoHorario';
import { MoedaDaUnidade } from './MoedaDaUnidade';

type Unidade = { id: string; nome: string; cep: string; endereco: string; cidade: string; uf: string; raioKm: number; metaMes: number | null; principal: boolean };
type Resposta = { unidade: Unidade; empresa: string; podeEditar: boolean; podeRenomear: boolean };
type Form = { nome: string; cep: string; endereco: string; cidade: string; uf: string; raioKm: string; metaMes: string };

// Fora do Brasil o código postal fica como a pessoa digitou (sem a máscara do CEP).
const paraForm = (u: Unidade, brasil: boolean): Form => ({
  nome: u.nome,
  cep: brasil ? mascaraCep(u.cep || '') : u.cep || '',
  endereco: u.endereco || '',
  cidade: u.cidade || '',
  uf: u.uf || '',
  raioKm: String(u.raioKm ?? 10),
  metaMes: u.metaMes ? String(u.metaMes) : '',
});

export function AjustesDaUnidade({ onToast, irPara }: { onToast: (m: string) => void; irPara: (aba: 'provedores' | 'travas' | 'regras', grupo?: string) => void }) {
  const [r, setR] = useState<Resposta | null>(null);
  const [f, setF] = useState<Form | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const brasil = useNoBrasil();

  useEffect(() => {
    Promise.all([chamar<Resposta>('/api/rede/unidade-atual/ajustes'), carregarPais()]).then(
      ([x, pais]) => {
        setR(x);
        setF(paraForm(x.unidade, pais === 'BR'));
      },
      (e) => setErro(e instanceof Error ? e.message : tr('Falha ao carregar.'))
    );
  }, []);

  if (!r || !f) return <p className="cab-vazio">{erro || tr('Carregando…')}</p>;
  const pode = r.podeEditar;
  const mudou = JSON.stringify(f) !== JSON.stringify(paraForm(r.unidade, brasil));
  const campo = (k: keyof Form) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }), disabled: !pode || ocupado });

  const completarPeloCep = async () => {
    if (!brasil || digitosDoCep(f.cep).length !== 8) return;
    try {
      const e = await buscarCep(f.cep);
      setF((v) => (v ? { ...v, endereco: v.endereco || e.endereco, cidade: e.cidade || v.cidade, uf: e.uf || v.uf } : v));
    } catch {
      /* CEP não achado: a pessoa preenche */
    }
  };

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setOcupado(true);
    setErro('');
    try {
      const corpo: Record<string, unknown> = {
        cep: brasil ? digitosDoCep(f.cep) : f.cep.trim(),
        endereco: f.endereco,
        cidade: f.cidade,
        uf: f.uf,
        raioKm: Number(f.raioKm) || 10,
        metaMes: Number(String(f.metaMes).replace(/\./g, '').replace(',', '.')) || 0,
      };
      if (r.podeRenomear) corpo.nome = f.nome;
      const x = await chamar<Resposta>('/api/rede/unidade-atual/ajustes', { method: 'PATCH', body: corpo });
      setR(x);
      setF(paraForm(x.unidade, brasil));
      onToast(tr('Ajustes da unidade salvos'));
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Não deu para salvar.'));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="au">
      <form className="au-card" onSubmit={salvar}>
        <header className="au-cab">
          <div>
            <span className="au-kicker">{nomePadrao(r.empresa) || tr('Unidade')}</span>
            <h2>{nomePadrao(r.unidade.nome)}</h2>
          </div>
          {!pode && <span className="au-so-ver">{tr('Só o dono ou o gestor desta unidade muda estes dados.')}</span>}
        </header>

        <fieldset className="au-grade" disabled={!pode || ocupado}>
          <label className="au-largo">
            <span>{tr('Nome da unidade')}</span>
            <input className="input" {...campo('nome')} disabled={!r.podeRenomear || ocupado} title={r.podeRenomear ? undefined : tr('Só o dono muda o nome')} />
          </label>
          <label>
            <span>{brasil ? tr('CEP') : tr('Código postal')}</span>
            {brasil ? (
              <input className="input" inputMode="numeric" {...campo('cep')} onChange={(e) => setF({ ...f, cep: mascaraCep(e.target.value) })} onBlur={completarPeloCep} placeholder="00000-000" />
            ) : (
              <input className="input" autoComplete="postal-code" {...campo('cep')} />
            )}
          </label>
          <label className="au-largo">
            <span>{tr('Endereço')}</span>
            <input className="input" {...campo('endereco')} placeholder={tr('Rua, número, bairro')} />
          </label>
          <label>
            <span>{tr('Cidade')}</span>
            <input className="input" {...campo('cidade')} />
          </label>
          {brasil ? (
            <label className="au-curto">
              <span>{tr('UF')}</span>
              <input className="input" maxLength={2} {...campo('uf')} onChange={(e) => setF({ ...f, uf: e.target.value.toUpperCase() })} />
            </label>
          ) : (
            <label>
              <span>{tr('Estado / região')}</span>
              <input className="input" {...campo('uf')} />
            </label>
          )}
          <label>
            <span>
              <MapPin size={13} aria-hidden /> {tr('Área atendida (raio em km)')}
            </span>
            <input className="input num" inputMode="decimal" {...campo('raioKm')} />
          </label>
          {r.unidade.metaMes !== null && (
            <label>
              <span>
                <Target size={13} aria-hidden /> {tr('Meta do mês (R$)')}
              </span>
              <input className="input num" inputMode="decimal" {...campo('metaMes')} placeholder={tr('sem meta')} />
            </label>
          )}
        </fieldset>

        {erro && <p className="proposal-error" role="alert">{erro}</p>}
        {pode && (
          <div className="pg-form-acoes">
            <button className="pg-btn" type="button" disabled={!mudou || ocupado} onClick={() => setF(paraForm(r.unidade, brasil))}>
              {tr('Desfazer')}
            </button>
            <button className="pg-btn is-primario" type="submit" disabled={!mudou || ocupado}>
              {tr('Salvar')}
            </button>
          </div>
        )}
      </form>

      <FusoHorario onToast={onToast} />
      <MoedaDaUnidade />

      <section className="au-atalhos" aria-label={tr('Outros ajustes desta unidade')}>
        <h3>{tr('Também é desta unidade')}</h3>
        <button type="button" onClick={() => irPara('provedores', 'whatsapp')}>
          <MessageSquare size={16} aria-hidden />
          <span>
            <strong>{tr('Números de WhatsApp')}</strong>
            <small>{tr('Cada unidade conecta os seus.')}</small>
          </span>
        </button>
        <button type="button" onClick={() => irPara('provedores', 'ia')}>
          <Plug size={16} aria-hidden />
          <span>
            <strong>{tr('Conexões')}</strong>
            <small>{brasil ? tr('IA, voz, Pix e e-mail: usa o padrão da empresa ou o da unidade.') : tr('IA, voz e e-mail: usa o padrão da empresa ou o da unidade.')}</small>
          </span>
        </button>
        <button type="button" onClick={() => irPara('travas')}>
          <CalendarClock size={16} aria-hidden />
          <span>
            <strong>{tr('Horário e limites de envio')}</strong>
            <small>{tr('Quando a unidade responde e quanto manda por dia.')}</small>
          </span>
        </button>
        <button type="button" onClick={() => irPara('regras')}>
          <Scale size={16} aria-hidden />
          <span>
            <strong>{tr('Regras de trabalho')}</strong>
            <small>{tr('O que a empresa liberou para a unidade ajustar.')}</small>
          </span>
        </button>
      </section>
    </div>
  );
}
