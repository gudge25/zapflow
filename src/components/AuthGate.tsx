import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { ZapFlowLogo } from './ZapFlowLogo';
import { Mascote } from './Mascote';
import { LanguageSwitcher } from './LanguageSwitcher';
import { tr, termosDeUsoUrl } from '../i18n';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface AuthGateProps {
  initialized: boolean;
  onAuthenticated: (user: AuthUser, opts?: { firstSetup?: boolean }) => void;
  /** Só mostra a tela (?preview=instalacao): não envia nada ao servidor. */
  preview?: boolean;
}

function getPasswordStrength(pwd: string): { score: number; label: string; tone: 'weak' | 'mid' | 'strong' } {
  if (!pwd) return { score: 0, label: '', tone: 'weak' };
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (pwd.length >= 12) score += 1;
  if (/[A-Za-zÀ-ÿ]/.test(pwd) && /\d/.test(pwd)) score += 1;
  if (/[^A-Za-zÀ-ÿ0-9]/.test(pwd)) score += 1;
  if (score <= 1) return { score: 1, label: tr('Fraca'), tone: 'weak' };
  if (score <= 2) return { score: 2, label: tr('Boa'), tone: 'mid' };
  return { score: 3, label: tr('Forte'), tone: 'strong' };
}

export const AuthGate: React.FC<AuthGateProps> = ({ initialized, onAuthenticated, preview = false }) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [previewDone, setPreviewDone] = useState(false);
  const [aceitouTermos, setAceitouTermos] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  // Step 2: Company Profile right during account creation!
  const [companyName, setCompanyName] = useState('');
  const [segment, setSegment] = useState('');
  const [whatWeDo, setWhatWeDo] = useState('');
  const [whoWeServe, setWhoWeServe] = useState('');
  const [toneOfVoice, setToneOfVoice] = useState('');
  const [blacklist, setBlacklist] = useState('');
  const [forbiddenJargon, setForbiddenJargon] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const strength = getPasswordStrength(password);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || tr('Erro HTTP {{v0}}', { v0: res.status }));
      onAuthenticated(json.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Falha ao entrar.'));
    } finally {
      setBusy(false);
    }
  };

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) return setError(tr('Informe seu nome completo.'));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError(tr('Informe um e-mail válido.'));
    if (password.length < 8 || !/[A-Za-zÀ-ÿ]/.test(password) || !/\d/.test(password)) {
      return setError(tr('A senha precisa ter pelo menos 8 caracteres, com letras e números.'));
    }
    if (password !== confirmPassword) return setError(tr('As senhas não coincidem.'));
    setStep(2);
  };

  const handleCompleteSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (preview) {
      setPreviewDone(true);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          companyProfile: {
            companyName: companyName.trim(),
            segment: segment.trim(),
            whatWeDo: whatWeDo.trim(),
            whoWeServe: whoWeServe.trim(),
            toneOfVoice: toneOfVoice.trim(),
            blacklist,
            forbiddenJargon,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || tr('Erro HTTP {{v0}}', { v0: res.status }));
      onAuthenticated(json.user, { firstSetup: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Falha ao criar conta.'));
    } finally {
      setBusy(false);
    }
  };

  if (!initialized) {
    // Criar a conta: o mesmo palco das novidades, com o print do painel no fundo e o bonequinho.
    // Depois daqui vêm as boas-vindas e os primeiros passos (PrimeiraConta.tsx).
    const titulo = step === 1 ? tr('Vamos criar sua conta') : tr('Agora, a sua empresa');
    const descricao =
      step === 1
        ? tr('Você fica como dono desta instalação. Depois daqui, só entra quem você convidar.')
        : tr('O nome aparece no painel e nas propostas. O resto ensina a IA a falar do seu jeito, e dá para preencher depois.');
    return (
      <div className="nv pc pc-setup is-aberta" role="main" aria-label={tr('Instalação do ZapFlow')}>
        <LanguageSwitcher className="is-floating" />
        <div className="bv-aurora" aria-hidden="true">
          <i className="bv-mancha bv-mancha-1" />
          <i className="bv-mancha bv-mancha-2" />
          <i className="bv-mancha bv-mancha-3" />
        </div>
        <div className="bv-pontos" aria-hidden="true" />
        <div className="pc-fundo" aria-hidden="true">
          <img src="/primeira-conta/fundo.jpg" alt="" draggable={false} />
        </div>

        <div className="nv-tudo">
          <header className="nv-topo">
            <span className="nv-marca">
              <ZapFlowLogo size={26} />
              <b>ZapFlow</b>
              <span>{tr('Instalação')}</span>
            </span>
            <span className="pc-seguro" title={tr('Sessão HttpOnly, senha com scrypt, proteção CSRF e trava contra força bruta')}>
              <ShieldCheck size={15} /> {' '}{tr('Senha cifrada e sessão protegida')}
            </span>
          </header>

          <div className="pc-setup-centro">
            {preview && (
              <div className="onb-preview-note" role="status">
                <strong>{tr('Modo visualização.')}</strong>{' '}
                {previewDone
                  ? tr('Tudo certo: numa instalação nova, aqui a conta seria criada e os primeiros passos começariam. Nada foi salvo.')
                  : tr('É assim que a instalação aparece para quem abre o ZapFlow pela primeira vez. Nada do que você digitar aqui é salvo.')}{' '}
                <a href="/">{tr('Voltar ao painel')}</a>
              </div>
            )}

            <div className="pc-setup-cabeca">
              <div className="pc-setup-boneco" aria-hidden="true">
                <Mascote key={step} pose={step === 1 ? 'acena' : 'feliz'} tamanho={92} className="entra" />
                <span key={`f-${step}`} className="nv-fala">
                  {step === 1 ? tr('Oi! Eu sou o ZapFlow.') : tr('Quase lá!')}
                </span>
              </div>
              <h1 key={`t-${step}`} className="nv-titulo">
                {titulo}
              </h1>
              <p key={`p-${step}`} className="nv-desc">
                {descricao}
              </p>
            </div>

            <div className="pc-cartao" key={`c-${step}`}>
              {step === 1 ? (
                <form className="auth-form" onSubmit={handleNextStep}>
                  {error && <div className="auth-error" role="alert">{error}</div>}

                  <label className="auth-field">
                    <span>{tr('Seu nome')}</span>
                    <input className="input" placeholder={tr('Ex.: Ana Ribeiro')} value={name} onChange={(e) => setName(e.target.value)} required autoFocus autoComplete="name" />
                  </label>

                  <label className="auth-field">
                    <span>{tr('E-mail de acesso')}</span>
                    <input
                      className="input"
                      type="email"
                      autoComplete="username"
                      placeholder={tr('voce@suaempresa.com')}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </label>

                  <div className="auth-grid-2">
                    <label className="auth-field">
                      <span>{tr('Senha')}</span>
                      <div className="auth-pwd-wrap">
                        <input
                          className="input"
                          type={showPwd ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder={tr('8 ou mais, letras e números')}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                        />
                        <button type="button" className="auth-pwd-eye" onClick={() => setShowPwd((v) => !v)} aria-label={showPwd ? tr('Ocultar senha') : tr('Mostrar senha')}>
                          {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </label>
                    <label className="auth-field">
                      <span>{tr('Repita a senha')}</span>
                      <input
                        className="input"
                        type={showPwd ? 'text' : 'password'}
                        autoComplete="new-password"
                        placeholder={tr('A mesma senha')}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                      />
                    </label>
                  </div>
                  {password && (
                    <div className={`auth-strength is-${strength.tone}`}>
                      <div className="auth-strength-bars">
                        <i className={strength.score >= 1 ? 'on' : ''} />
                        <i className={strength.score >= 2 ? 'on' : ''} />
                        <i className={strength.score >= 3 ? 'on' : ''} />
                      </div>
                      <span>{tr('Força:')}{' '} {strength.label}</span>
                    </div>
                  )}

                  <div className="auth-actions-row">
                    <button type="submit" className="nv-btn nv-btn-acao auth-submit">
                      {tr('Continuar')}{' '} <ArrowRight size={16} />
                    </button>
                  </div>
                </form>
              ) : (
                <form className="auth-form" onSubmit={handleCompleteSetup}>
                  {error && <div className="auth-error" role="alert">{error}</div>}

                  <div className="auth-grid-2">
                    <label className="auth-field">
                      <span>{tr('Nome da empresa')}</span>
                      <input className="input" placeholder={tr('Ex.: Clínica Prime')} value={companyName} onChange={(e) => setCompanyName(e.target.value)} autoFocus />
                    </label>
                    <label className="auth-field">
                      <span>{tr('Segmento')}</span>
                      <input className="input" placeholder={tr('Ex.: Saúde, Advocacia')} value={segment} onChange={(e) => setSegment(e.target.value)} />
                    </label>
                  </div>

                  <label className="auth-field">
                    <span>{tr('O que a empresa faz')}</span>
                    <textarea className="textarea" rows={2} placeholder={tr('Em uma ou duas frases: o que você vende ou entrega')} value={whatWeDo} onChange={(e) => setWhatWeDo(e.target.value)} />
                  </label>

                  <details className="pc-mais">
                    <summary>
                      {tr('Como a IA deve atender')}{' '} <small>{tr('opcional')}</small>
                      <ChevronDown size={16} aria-hidden="true" />
                    </summary>
                    <div className="pc-mais-corpo">
                      <div className="auth-grid-2">
                        <label className="auth-field">
                          <span>{tr('Para quem você vende')}</span>
                          <input className="input" placeholder={tr('O cliente ideal e a dor que resolve')} value={whoWeServe} onChange={(e) => setWhoWeServe(e.target.value)} />
                        </label>
                        <label className="auth-field">
                          <span>{tr('Tom de voz')}</span>
                          <input className="input" placeholder={tr('Ex.: consultivo, direto e humano')} value={toneOfVoice} onChange={(e) => setToneOfVoice(e.target.value)} />
                        </label>
                      </div>
                      <div className="auth-grid-2">
                        <label className="auth-field">
                          <span>{tr('Assuntos proibidos')}</span>
                          <input className="input" placeholder={tr('Separe por vírgula')} value={blacklist} onChange={(e) => setBlacklist(e.target.value)} />
                        </label>
                        <label className="auth-field">
                          <span>{tr('Palavras que você não usa')}</span>
                          <input className="input" placeholder={tr('Ex.: querido, promoção relâmpago')} value={forbiddenJargon} onChange={(e) => setForbiddenJargon(e.target.value)} />
                        </label>
                      </div>
                    </div>
                  </details>

                  <label className="auth-terms">
                    <input type="checkbox" checked={aceitouTermos} onChange={(e) => setAceitouTermos(e.target.checked)} required />
                    <span>
                      {tr('Li e aceito os')}{' '}
                      <a href={termosDeUsoUrl()} target="_blank" rel="noreferrer">
                        {tr('Termos de Uso')}
                      </a>
                      {tr('. Sei que o WhatsApp por QR (Baileys) não é oficial e que cuido dos dados dos meus clientes (LGPD).')}
                    </span>
                  </label>

                  <div className="auth-actions-row">
                    <button type="button" className="nv-btn nv-btn-ghost" onClick={() => { setError(''); setStep(1); }} disabled={busy}>
                      <ArrowLeft size={16} /> {' '}{tr('Voltar')}
                    </button>
                    <button type="submit" className="nv-btn nv-btn-acao auth-submit" disabled={busy}>
                      {busy ? tr('Criando sua conta…') : tr('Criar conta e entrar')} <Check size={16} />
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="nv-passos pc-setup-passos" aria-label={tr('Passo {{v0}} de 2', { v0: step })}>
              <span className={step === 1 ? 'atual' : 'feito'}>
                <i />
              </span>
              <span className={step === 2 ? 'atual' : ''}>
                <i />
              </span>
              <span className="nv-conta">{tr('Passo')}{' '} {step} {' '}{tr('de 2')}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-gate">
      <LanguageSwitcher className="is-floating" />
      <div className="auth-dots" aria-hidden="true" />
      <div className={`auth-card ${!initialized && step === 2 ? 'is-wide' : ''}`}>
        <div className="auth-brand">
          <div className="auth-logo-box">
            <ZapFlowLogo size={34} />
          </div>
          <div>
            <strong>ZapFlow OS</strong>
            <span>{initialized ? tr('Acesso protegido') : tr('Instalação inicial segura')}</span>
          </div>
          <span className="auth-sec-pill" title={tr('Sessão HttpOnly, hash scrypt, proteção CSRF e anti-força-bruta')}>
            <ShieldCheck size={13} /> {' '}{tr('VPS Blindado')}
          </span>
        </div>

        {initialized ? (
          <form className="auth-form" onSubmit={handleLogin}>
            <div className="auth-head">
              <h1>{tr('Entrar na operação')}</h1>
              <p>{tr('Use seu e-mail e senha de administrador para acessar o CRM.')}</p>
            </div>

            {error && <div className="auth-error" role="alert">{error}</div>}

            <label className="auth-field">
              <span>{tr('E-mail')}</span>
              <input
                className="input"
                type="email"
                autoComplete="username"
                placeholder={tr('voce@suaempresa.com')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </label>

            <label className="auth-field">
              <span>{tr('Senha')}</span>
              <div className="auth-pwd-wrap">
                <input
                  className="input"
                  type={showPwd ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="auth-pwd-eye"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? tr('Ocultar senha') : tr('Mostrar senha')}
                >
                  {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>

            <button type="submit" className="btn btn-acao auth-submit" disabled={busy}>
              <Lock size={14} /> {busy ? tr('Verificando…') : tr('Entrar no ZapFlow')}
            </button>
          </form>
        ) : null}

        <footer className="auth-footer">
          <span>{tr('Cookie HttpOnly · Senha scrypt · Proteção CSRF · Rate limit anti-força-bruta')}</span>
        </footer>
      </div>
    </div>
  );
};
