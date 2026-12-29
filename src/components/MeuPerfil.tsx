import React, { useEffect, useRef, useState } from 'react';
import { AtSign, Bell, Camera, Eye, KeyRound, LogOut, Moon, Settings2, Sun, Trash2, X } from 'lucide-react';
import { Avatar } from './ui/Kit';
import { IconeCargo } from './IconeCargo';
import { carregarEu, useEu } from '../lib/rede';
import { carregarFotos } from '../lib/fotos';
import { BackupUnidade } from './BackupUnidade';
import { definirAnimacoes, useAnimacoes } from '../lib/animacoes';
import { tr } from '../i18n';

type Perfil = {
  id: string;
  nome: string;
  email: string;
  dono: boolean;
  foto: string | null;
  telefone: string;
  assinatura: string;
  cargos: { id: string; nome: string; icone: string; cor: string }[];
  nivel: number | null;
  verValores: boolean;
  unidades: { id: string; nome: string }[];
};

const NOME_ALCANCE: Record<string, string> = { meus: tr('Só os seus'), equipe: tr('Você e sua equipe'), unidade: tr('A unidade toda') };
const NOME_MODULO: Record<string, string> = { conversas: tr('Conversas'), clientes: tr('Clientes'), funil: tr('Funil'), propostas: tr('Propostas'), contratos: tr('Contratos'), processos: tr('Processos'), agenda: tr('Agenda') };

/** Reduz a foto para 320×320 (corte quadrado no centro) antes de enviar. */
function prepararFoto(arquivo: File): Promise<string> {
  return new Promise((ok, falha) => {
    const img = new Image();
    const url = URL.createObjectURL(arquivo);
    img.onload = () => {
      const lado = Math.min(img.width, img.height);
      const c = document.createElement('canvas');
      c.width = c.height = 320;
      c.getContext('2d')!.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 320, 320);
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => falha(new Error(tr('Não deu para ler essa imagem.')));
    img.src = url;
  });
}

async function chamar<T>(url: string, method: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || tr('Não foi possível salvar.'));
  return j as T;
}

export function MeuPerfil({
  aberto,
  fechar,
  tema,
  trocarTema,
  abrirConfiguracoes,
  sair,
  onToast,
}: {
  aberto: boolean;
  fechar: () => void;
  tema: 'light' | 'dark';
  trocarTema: () => void;
  abrirConfiguracoes?: () => void;
  sair: () => void;
  onToast: (m: string) => void;
}) {
  const eu = useEu();
  const animacoes = useAnimacoes();
  const [p, setP] = useState<Perfil | null>(null);
  const [rascunho, setRascunho] = useState({ nome: '', telefone: '', assinatura: '' });
  const [senha, setSenha] = useState({ atual: '', nova: '', confirma: '' });
  const [novoEmail, setNovoEmail] = useState<null | { email: string; senha: string }>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState<string | null>(null);
  // Aviso no WhatsApp: o mesmo opt-in do sino (rede_avisos_whats), com o telefone do perfil.
  const [whats, setWhats] = useState<{ ativo: boolean; telefone: string; ligadoNaEmpresa: boolean } | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!aberto) return;
    setErro('');
    chamar<{ perfil: Perfil }>('/api/perfil', 'GET')
      .then(({ perfil }) => {
        setP(perfil);
        setRascunho({ nome: perfil.nome, telefone: perfil.telefone, assinatura: perfil.assinatura });
      })
      .catch((e) => setErro(e.message));
    chamar<{ ativo: boolean; telefone: string; ligadoNaEmpresa: boolean }>('/api/avisos/whatsapp', 'GET')
      .then((w) => setWhats({ ativo: w.ativo, telefone: w.telefone, ligadoNaEmpresa: w.ligadoNaEmpresa }))
      .catch(() => setWhats(null));
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [aberto, fechar]);

  if (!aberto) return null;

  async function salvarDados(e: React.FormEvent) {
    e.preventDefault();
    setOcupado('dados');
    setErro('');
    try {
      const { perfil } = await chamar<{ perfil: Perfil }>('/api/perfil', 'PATCH', rascunho);
      setP(perfil);
      await carregarEu();
      onToast(tr('Perfil salvo.'));
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(null);
    }
  }

  async function mudarWhats(ativo: boolean) {
    if (!p || !whats) return;
    const telefone = (p.telefone || whats.telefone || '').replace(/\D/g, '');
    if (ativo && telefone.length < 10) return setErro(tr('Coloque seu telefone com DDD em "Seus dados" e salve antes de ligar.'));
    setErro('');
    try {
      const w = await chamar<{ ativo: boolean; telefone: string; ligadoNaEmpresa: boolean }>('/api/avisos/whatsapp', 'PUT', { ativo, telefone });
      setWhats({ ativo: w.ativo, telefone: w.telefone, ligadoNaEmpresa: w.ligadoNaEmpresa });
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  async function trocarFoto(f: File | undefined) {
    if (!f || !p) return;
    setOcupado('foto');
    setErro('');
    try {
      const dataUrl = await prepararFoto(f);
      const { foto } = await chamar<{ foto: string }>('/api/perfil/foto', 'POST', { dataUrl });
      setP({ ...p, foto });
      await Promise.all([carregarEu(), carregarFotos(true)]);
      onToast(tr('Foto atualizada.'));
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(null);
      if (arquivo.current) arquivo.current.value = '';
    }
  }

  async function tirarFoto() {
    if (!p) return;
    setOcupado('foto');
    try {
      await chamar('/api/perfil/foto', 'DELETE');
      setP({ ...p, foto: null });
      await Promise.all([carregarEu(), carregarFotos(true)]);
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(null);
    }
  }

  async function trocarEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!novoEmail || !p) return;
    setOcupado('email');
    setErro('');
    try {
      const r = await chamar<{ perfil: Perfil }>('/api/perfil/email', 'POST', { email: novoEmail.email, senha: novoEmail.senha });
      setP({ ...p, email: r.perfil.email });
      setNovoEmail(null);
      await carregarEu();
      onToast(tr('E-mail trocado. Use o novo para entrar.'));
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(null);
    }
  }

  async function trocarSenha(e: React.FormEvent) {
    e.preventDefault();
    if (senha.nova !== senha.confirma) return setErro(tr('A senha nova e a confirmação não batem.'));
    setOcupado('senha');
    setErro('');
    try {
      await chamar('/api/auth/change-password', 'POST', { currentPassword: senha.atual, newPassword: senha.nova });
      setSenha({ atual: '', nova: '', confirma: '' });
      onToast(tr('Senha trocada. Os outros aparelhos saíram da conta.'));
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setOcupado(null);
    }
  }

  const alcances = Object.entries(eu.alcance || {}).filter(([m]) => eu.dono || eu.permissoes.modulos[m]?.includes('ver'));
  const mudou = p && (rascunho.nome !== p.nome || rascunho.telefone !== p.telefone || rascunho.assinatura !== p.assinatura);

  return (
    <div className="mp-fundo" onClick={fechar}>
      <aside className="mp" role="dialog" aria-modal="true" aria-label={tr('Meu perfil')} onClick={(e) => e.stopPropagation()}>
        <header className="mp-topo">
          <span className="mp-rotulo">{tr('Meu perfil')}</span>
          <button className="mp-fechar" type="button" onClick={fechar} aria-label={tr('Fechar')}>
            <X size={16} />
          </button>
        </header>

        {!p ? (
          <div className="mp-carregando">{erro || tr('Carregando…')}</div>
        ) : (
          <div className="mp-corpo">
            <section className="mp-quem">
              <div className="mp-foto">
                <Avatar nome={p.nome} foto={p.foto} tamanho={88} />
                <button className="mp-foto-btn" type="button" onClick={() => arquivo.current?.click()} disabled={ocupado === 'foto'} aria-label={tr('Trocar foto')} title={tr('Trocar foto')}>
                  <Camera size={15} />
                </button>
                <input ref={arquivo} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => trocarFoto(e.target.files?.[0])} />
              </div>
              <div className="mp-quem-txt">
                <strong>{p.nome}</strong>
                <span>{p.email}</span>
                <div className="mp-cargos">
                  {p.cargos.map((c) => (
                    <span key={c.id} className="mp-cargo">
                      <IconeCargo icone={c.icone} cor={c.cor} tamanho={18} />
                      {c.nome}
                    </span>
                  ))}
                  {!p.dono && p.nivel !== null && <span className="mp-nivel" title={tr('Nível na hierarquia (1 é o topo)')}>{tr('Nível {{nivel}}', { nivel: p.nivel })}</span>}
                </div>
                {p.foto && (
                  <button className="mp-link" type="button" onClick={tirarFoto} disabled={ocupado === 'foto'}>
                    <Trash2 size={12} /> {tr('Tirar foto')}
                  </button>
                )}
              </div>
            </section>

            {erro && (
              <div className="pg-erro" role="alert">
                <span>{erro}</span>
              </div>
            )}

            <form className="mp-bloco" onSubmit={salvarDados}>
              <h3>{tr('Seus dados')}</h3>
              <label className="mp-campo">
                <span>{tr('Nome', { context: 'pessoa' })}</span>
                <input className="input" value={rascunho.nome} onChange={(e) => setRascunho({ ...rascunho, nome: e.target.value })} />
              </label>
              <label className="mp-campo">
                <span>{tr('Telefone')}</span>
                <input className="input" inputMode="tel" placeholder="(31) 99999-0000" value={rascunho.telefone} onChange={(e) => setRascunho({ ...rascunho, telefone: e.target.value })} />
              </label>
              <label className="mp-campo">
                <span>{tr('Assinatura')}</span>
                <textarea className="input" rows={2} placeholder={tr('Ex.: Ana · Recepção · Unidade Centro')} value={rascunho.assinatura} onChange={(e) => setRascunho({ ...rascunho, assinatura: e.target.value })} />
                <small>{tr('Vai no fim das mensagens que você escolher assinar.')}</small>
              </label>
              <div className="mp-acoes">
                <button className="pg-btn is-primario" type="submit" disabled={!mudou || ocupado === 'dados'}>
                  {tr('Salvar')}
                </button>
              </div>
            </form>

            <form className="mp-bloco" onSubmit={trocarEmail}>
              <h3>
                <AtSign size={14} /> {tr('E-mail de login')}
              </h3>
              {!novoEmail ? (
                <div className="mp-linha-email">
                  <span>{p.email}</span>
                  <button className="pg-btn" type="button" onClick={() => setNovoEmail({ email: '', senha: '' })}>
                    {tr('Trocar')}
                  </button>
                </div>
              ) : (
                <>
                  <label className="mp-campo">
                    <span>{tr('Novo e-mail')}</span>
                    <input className="input" type="email" autoComplete="email" value={novoEmail.email} onChange={(e) => setNovoEmail({ ...novoEmail, email: e.target.value })} autoFocus />
                  </label>
                  <label className="mp-campo">
                    <span>{tr('Sua senha atual (para confirmar)')}</span>
                    <input className="input" type="password" autoComplete="current-password" value={novoEmail.senha} onChange={(e) => setNovoEmail({ ...novoEmail, senha: e.target.value })} />
                  </label>
                  <div className="mp-acoes">
                    <button className="pg-btn" type="button" onClick={() => setNovoEmail(null)}>
                      {tr('Cancelar')}
                    </button>
                    <button className="pg-btn is-primario" type="submit" disabled={!novoEmail.email || !novoEmail.senha || ocupado === 'email'}>
                      {tr('Trocar e-mail')}
                    </button>
                  </div>
                </>
              )}
            </form>

            <form className="mp-bloco" onSubmit={trocarSenha}>
              <h3>
                <KeyRound size={14} /> {tr('Senha')}
              </h3>
              <input type="text" name="username" autoComplete="username" value={p.email} readOnly hidden />
              <label className="mp-campo">
                <span>{tr('Senha atual')}</span>
                <input className="input" type="password" autoComplete="current-password" value={senha.atual} onChange={(e) => setSenha({ ...senha, atual: e.target.value })} />
              </label>
              <div className="mp-duas">
                <label className="mp-campo">
                  <span>{tr('Nova senha')}</span>
                  <input className="input" type="password" autoComplete="new-password" value={senha.nova} onChange={(e) => setSenha({ ...senha, nova: e.target.value })} />
                </label>
                <label className="mp-campo">
                  <span>{tr('Repita a nova')}</span>
                  <input className="input" type="password" autoComplete="new-password" value={senha.confirma} onChange={(e) => setSenha({ ...senha, confirma: e.target.value })} />
                </label>
              </div>
              <div className="mp-acoes">
                <button className="pg-btn" type="submit" disabled={!senha.atual || !senha.nova || ocupado === 'senha'}>
                  {tr('Trocar senha')}
                </button>
              </div>
            </form>

            <section className="mp-bloco">
              <h3>
                <Bell size={14} /> {tr('Avisos')}
              </h3>
              <div className="mp-lista">
                <div className="mp-linha">
                  <span>
                    <b>{tr('Sino do ZapFlow')}</b>
                    <small>{tr('Sempre ligado: tudo que é seu aparece no sino.')}</small>
                  </span>
                  <span className="mp-fixo">{tr('Ligado')}</span>
                </div>
                <label className="mp-linha">
                  <span>
                    <b>{tr('No meu WhatsApp')}</b>
                    <small>
                      {whats && !whats.ligadoNaEmpresa
                        ? tr('A empresa ainda não ligou os avisos por WhatsApp.')
                        : tr('O que for urgente chega no telefone dos seus dados.')}
                    </small>
                  </span>
                  <input type="checkbox" className="mp-chave" disabled={!whats} checked={Boolean(whats?.ativo)} onChange={(e) => mudarWhats(e.target.checked)} />
                </label>
              </div>
            </section>

            <section className="mp-bloco">
              <h3>
                {tema === 'dark' ? <Moon size={14} /> : <Sun size={14} />} {tr('Aparência')}
              </h3>
              <div className="mp-tema" role="radiogroup" aria-label={tr('Tema')}>
                <button type="button" role="radio" aria-checked={tema === 'light'} className={tema === 'light' ? 'on' : ''} onClick={() => tema !== 'light' && trocarTema()}>
                  <Sun size={14} /> {tr('Claro')}
                </button>
                <button type="button" role="radio" aria-checked={tema === 'dark'} className={tema === 'dark' ? 'on' : ''} onClick={() => tema !== 'dark' && trocarTema()}>
                  <Moon size={14} /> {tr('Escuro')}
                </button>
              </div>
              <div className="mp-lista">
                <label className="mp-linha">
                  <span>
                    <b>{tr('Animações')}</b>
                    <small>
                      {animacoes.sistemaPedeMenos
                        ? tr('Seu computador pede menos movimento, então elas ficam desligadas.')
                        : tr('Na entrada e na troca entre o CRM e a Central. Desligadas, tudo aparece na hora.')}
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    className="mp-chave"
                    disabled={animacoes.sistemaPedeMenos}
                    checked={animacoes.ligadas}
                    onChange={(e) => definirAnimacoes(e.target.checked)}
                  />
                </label>
              </div>
            </section>

            {!p.dono && (
              <section className="mp-bloco">
                <h3>
                  <Eye size={14} /> {tr('O que você vê aqui')}
                </h3>
                <dl className="mp-ve">
                  {alcances.map(([m, a]) => (
                    <div key={m}>
                      <dt>{NOME_MODULO[m] || m}</dt>
                      <dd>{NOME_ALCANCE[a] || a}</dd>
                    </div>
                  ))}
                  <div>
                    <dt>{tr('Valores em R$')}</dt>
                    <dd>{p.verValores ? tr('Visíveis') : tr('Escondidos')}</dd>
                  </div>
                </dl>
                <small className="mp-nota">{tr('Quem define é o seu cargo. Precisa de mais? Fale com quem gerencia sua unidade.')}</small>
              </section>
            )}
            {(p.dono || (eu.permissoes?.especiais || []).includes('backup_unidade')) && <BackupUnidade />}

            <footer className="mp-pe">
              {p.dono && abrirConfiguracoes && (
                <button className="pg-btn" type="button" onClick={abrirConfiguracoes}>
                  <Settings2 size={14} /> {tr('Configurações do sistema')}
                </button>
              )}
              <button className="pg-btn" type="button" onClick={sair}>
                <LogOut size={14} /> {tr('Sair da conta')}
              </button>
            </footer>
          </div>
        )}
      </aside>
    </div>
  );
}
