// Ficha da empresa: em capítulos, com o crachá ao vivo do que os agentes vão ler.
import React, { useState } from 'react';
import { Ban, Check, Plus, RotateCcw, X } from 'lucide-react';
import type { CompanyProfile } from '../types';
import { tr } from '../i18n';

// Atalhos que escrevem no campo de tom: no idioma de quem preenche a ficha.
const TONS = [tr('Acolhedor'), tr('Direto'), tr('Consultivo'), tr('Descontraído'), tr('Formal'), tr('Técnico')];

const CAMPOS: { k: keyof CompanyProfile; rotulo: string }[] = [
  { k: 'companyName', rotulo: tr('nome') },
  { k: 'segment', rotulo: tr('segmento') },
  { k: 'whatWeDo', rotulo: tr('o que faz') },
  { k: 'whoWeServe', rotulo: tr('para quem') },
  { k: 'toneOfVoice', rotulo: tr('tom de voz') },
  { k: 'businessHours', rotulo: tr('horário') },
  { k: 'differentials', rotulo: tr('diferenciais') },
  { k: 'serviceRules', rotulo: tr('regras') },
];

const vazio = (v: unknown) => (Array.isArray(v) ? v.length === 0 : !String(v ?? '').trim());

function mesmo(a: CompanyProfile, b?: CompanyProfile) {
  const chaves: (keyof CompanyProfile)[] = ['companyName', 'segment', 'whatWeDo', 'whoWeServe', 'differentials', 'toneOfVoice', 'serviceRules', 'businessHours', 'blacklist', 'forbiddenJargon'];
  return chaves.filter((k) => JSON.stringify(a[k] ?? (Array.isArray(a[k]) ? [] : '')) !== JSON.stringify(b?.[k] ?? (Array.isArray(a[k]) ? [] : ''))).length;
}

function Capitulo({ n, titulo, sobre, children }: { n: string; titulo: string; sobre: string; children: React.ReactNode }) {
  return (
    <section className="fe-cap">
      <header>
        <span className="fe-cap-n">{n}</span>
        <div>
          <h3>{titulo}</h3>
          <p>{sobre}</p>
        </div>
      </header>
      <div className="fe-cap-campos">{children}</div>
    </section>
  );
}

function Etiquetas({ itens, tipo, placeholder, onAdd, onDel }: { itens: string[]; tipo: 'nunca' | 'evita'; placeholder: string; onAdd: (v: string) => void; onDel: (v: string) => void }) {
  const [rasc, setRasc] = useState('');
  const add = () => {
    if (rasc.trim()) onAdd(rasc.trim());
    setRasc('');
  };
  return (
    <div className={`fe-etiquetas is-${tipo}`}>
      {itens.map((i) => (
        <span key={i} className="fe-etiqueta">
          {tipo === 'nunca' && <Ban size={12} />} {i}
          <button type="button" aria-label={tr('Remover {{item}}', { item: i })} onClick={() => onDel(i)}>
            <X size={12} />
          </button>
        </span>
      ))}
      <span className="fe-etiqueta-nova">
        <input
          value={rasc}
          placeholder={placeholder}
          onChange={(e) => setRasc(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            } else if (e.key === 'Backspace' && !rasc && itens.length) onDel(itens[itens.length - 1]);
          }}
          onBlur={add}
        />
        <Plus size={13} aria-hidden />
      </span>
    </div>
  );
}

export function FichaEmpresa({
  perfil,
  setPerfil,
  original,
  salvando,
  onSalvar,
}: {
  perfil: CompanyProfile;
  setPerfil: React.Dispatch<React.SetStateAction<CompanyProfile>>;
  original?: CompanyProfile;
  salvando: boolean;
  onSalvar: () => void;
}) {
  const muda = <K extends keyof CompanyProfile>(k: K, v: CompanyProfile[K]) => setPerfil((p) => ({ ...p, [k]: v }));
  const lista = (k: 'blacklist' | 'forbiddenJargon') => ({
    onAdd: (v: string) => setPerfil((p) => ({ ...p, [k]: p[k].includes(v) ? p[k] : [...p[k], v] })),
    onDel: (v: string) => setPerfil((p) => ({ ...p, [k]: p[k].filter((x) => x !== v) })),
  });
  const faltam = CAMPOS.filter((c) => vazio(perfil[c.k]));
  const pct = Math.round(((CAMPOS.length - faltam.length) / CAMPOS.length) * 100);
  const mudou = mesmo(perfil, original);
  const tonsAtivos = perfil.toneOfVoice.split(/\s*,\s*|\s+e\s+/i).map((t) => t.trim().toLowerCase()).filter(Boolean);
  const alternaTom = (t: string) => {
    const tem = tonsAtivos.includes(t.toLowerCase());
    const novos = tem ? tonsAtivos.filter((x) => x !== t.toLowerCase()) : [...tonsAtivos, t.toLowerCase()];
    const txt = novos.map((x) => x[0].toUpperCase() + x.slice(1)).join(', ');
    muda('toneOfVoice', txt);
  };
  const nome = perfil.companyName.trim() || tr('Sua empresa');
  const iniciais = nome.split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const R = 26;
  const C = 2 * Math.PI * R;

  return (
    <div className="fe">
      <div className="fe-form">
        <Capitulo n="01" titulo={tr('Quem é a empresa')} sobre={tr('O nome vai na fachada da operação e é como os agentes se apresentam.')}>
          <div className="fe-dupla">
            <label className="fe-campo">
              <span>{tr('Nome')}</span>
              <input value={perfil.companyName} placeholder={tr('Studio Aurora, Clínica Prime…')} onChange={(e) => muda('companyName', e.target.value)} />
            </label>
            <label className="fe-campo">
              <span>{tr('Segmento')}</span>
              <input value={perfil.segment} placeholder={tr('Odontologia, e-commerce, advocacia…')} onChange={(e) => muda('segment', e.target.value)} />
            </label>
          </div>
          <label className="fe-campo">
            <span>{tr('O que vende ou entrega')}</span>
            <textarea rows={3} value={perfil.whatWeDo} placeholder={tr('Em poucas linhas, do jeito que você explicaria para um cliente.')} onChange={(e) => muda('whatWeDo', e.target.value)} />
          </label>
        </Capitulo>

        <Capitulo n="02" titulo={tr('Para quem', { context: 'publico' })} sobre={tr('Com isso os agentes sabem quem vale a pena puxar conversa e qual dor tocar.')}>
          <label className="fe-campo">
            <span>{tr('Cliente ideal e a dor que você resolve')}</span>
            <textarea rows={3} value={perfil.whoWeServe} placeholder={tr('Ex.: donos de clínica que perdem paciente porque demoram a responder.')} onChange={(e) => muda('whoWeServe', e.target.value)} />
          </label>
          <label className="fe-campo">
            <span>{tr('Diferenciais e garantias de verdade')}</span>
            <textarea rows={2} value={perfil.differentials} placeholder={tr('O que só você oferece, sem exagero.')} onChange={(e) => muda('differentials', e.target.value)} />
          </label>
        </Capitulo>

        <Capitulo n="03" titulo={tr('Como fala')} sobre={tr('O jeito da conversa no WhatsApp. Toque para escolher ou escreva o seu.')}>
          <div className="fe-campo">
            <span>{tr('Tom de voz')}</span>
            <div className="fe-tons">
              {TONS.map((t) => (
                <button key={t} type="button" className={tonsAtivos.includes(t.toLowerCase()) ? 'is-on' : ''} aria-pressed={tonsAtivos.includes(t.toLowerCase())} onClick={() => alternaTom(t)}>
                  {t}
                </button>
              ))}
            </div>
            <input value={perfil.toneOfVoice} placeholder={tr('Ou descreva: consultivo, sem formalidade exagerada…')} onChange={(e) => muda('toneOfVoice', e.target.value)} />
          </div>
          <label className="fe-campo">
            <span>{tr('Horário de atendimento')}</span>
            <input value={perfil.businessHours} placeholder={tr('Seg a Sex, 9h às 18h · Sáb 9h às 13h')} onChange={(e) => muda('businessHours', e.target.value)} />
          </label>
        </Capitulo>

        <Capitulo n="04" titulo={tr('O que nunca fazer')} sobre={tr('Os limites. Os agentes não falam, não prometem e não abordam nada daqui.')}>
          <div className="fe-campo">
            <span>{tr('Assuntos proibidos')}</span>
            <Etiquetas itens={perfil.blacklist} tipo="nunca" placeholder={tr('política, concorrentes… (Enter)')} {...lista('blacklist')} />
          </div>
          <div className="fe-campo">
            <span>{tr('Palavras que a empresa não usa')}</span>
            <Etiquetas itens={perfil.forbiddenJargon} tipo="evita" placeholder={tr('oi sumiu, promoção imperdível… (Enter)')} {...lista('forbiddenJargon')} />
          </div>
          <label className="fe-campo">
            <span>{tr('Regras do atendimento')}</span>
            <textarea rows={3} value={perfil.serviceRules} placeholder={tr('Nunca prometer prazo sem olhar a agenda; reclamação vai para humano…')} onChange={(e) => muda('serviceRules', e.target.value)} />
          </label>
        </Capitulo>
      </div>

      <aside className="fe-lado">
        <div className="fe-cracha">
          <span className="fe-cracha-furo" aria-hidden />
          <span className="fe-cracha-sobre">{tr('O que seus agentes leem')}</span>
          <div className="fe-cracha-topo">
            <div className="fe-cracha-mono">{iniciais}</div>
            <div>
              <strong>{nome}</strong>
              <small>{perfil.segment || tr('segmento')}</small>
            </div>
          </div>
          <dl>
            <div><dt>{tr('Vende')}</dt><dd className={!perfil.whatWeDo ? 'is-vazio' : ''}>{perfil.whatWeDo || tr('ainda não contou')}</dd></div>
            <div><dt>{tr('Para', { context: 'publico' })}</dt><dd className={!perfil.whoWeServe ? 'is-vazio' : ''}>{perfil.whoWeServe || tr('ainda não contou')}</dd></div>
            <div><dt>{tr('Fala')}</dt><dd className={!perfil.toneOfVoice ? 'is-vazio' : ''}>{perfil.toneOfVoice || tr('tom livre')}</dd></div>
            <div><dt>{tr('Atende')}</dt><dd className={!perfil.businessHours ? 'is-vazio' : ''}>{perfil.businessHours || tr('qualquer hora')}</dd></div>
          </dl>
          {(perfil.blacklist.length > 0 || perfil.forbiddenJargon.length > 0) && (
            <div className="fe-cracha-nunca">
              <span>{tr('Nunca')}</span>
              <div>
                {[...perfil.blacklist, ...perfil.forbiddenJargon].slice(0, 8).map((i) => (
                  <em key={i}>{i}</em>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="fe-pronta">
          <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden>
            <circle cx="32" cy="32" r={R} className="fe-anel-fundo" />
            <circle cx="32" cy="32" r={R} className="fe-anel" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} transform="rotate(-90 32 32)" />
          </svg>
          <div>
            <strong>{tr('{{pct}}% pronta', { pct })}</strong>
            <p>{faltam.length ? tr('Falta {{campos}}.', { campos: faltam.map((f) => f.rotulo).join(', ') }) : tr('Tudo que os agentes precisam saber.')}</p>
          </div>
        </div>
      </aside>

      <div className={`fe-barra ${mudou ? 'is-on' : ''}`} aria-hidden={!mudou}>
        <span>
          {tr('Você mudou {{count}} campos', { count: mudou })}
        </span>
        <button type="button" className="fe-desfazer" tabIndex={mudou ? 0 : -1} onClick={() => original && setPerfil({ ...perfil, ...original, blacklist: original.blacklist || [], forbiddenJargon: original.forbiddenJargon || [] })}>
          <RotateCcw size={14} /> {tr('Desfazer')}
        </button>
        <button type="button" className="fe-salvar" tabIndex={mudou ? 0 : -1} disabled={salvando} onClick={onSalvar}>
          <Check size={15} /> {salvando ? tr('Salvando…') : tr('Salvar ficha')}
        </button>
      </div>
    </div>
  );
}
