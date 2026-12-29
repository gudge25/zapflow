// Backup e restauração da unidade inteira (fica no Meu perfil de quem pode: dono e gestor).
import React, { useEffect, useRef, useState } from 'react';
import { DatabaseBackup, Download, RotateCcw, Upload } from 'lucide-react';
import { nomePadrao } from '../lib/nomes-padrao';
import { tr, dateLocale } from '../i18n';

type Estado = { unidade: { id: string; nome: string } | null; copias: string[] };
type Resultado = { tabelas: number; linhas: number; feitoEm: string; copiaAntes: string };

const quando = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' });
};
const tamanho = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export function BackupUnidade() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [senha, setSenha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [feito, setFeito] = useState<Resultado | null>(null);
  const [desfeito, setDesfeito] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/backup-unidade', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setEstado({ unidade: j.unidade, copias: j.copias || [] }))
      .catch(() => {});
  }, []);
  if (!estado) return null;
  const nome = nomePadrao(estado.unidade?.nome) || tr('esta unidade');

  const restaurar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!arquivo || !senha) return;
    setOcupado(true);
    setErro('');
    try {
      const r = await fetch('/api/backup-unidade/restaurar', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Senha': encodeURIComponent(senha) },
        body: arquivo,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || tr('Não restaurou.'));
      setFeito(j);
      setArquivo(null);
      if (input.current) input.current.value = '';
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Não restaurou.'));
    } finally {
      setOcupado(false);
    }
  };
  const desfazer = async () => {
    if (!feito || !senha) return;
    setOcupado(true);
    setErro('');
    try {
      const r = await fetch('/api/backup-unidade/desfazer', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha, copia: feito.copiaAntes }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || tr('Não desfez.'));
      setDesfeito(true);
    } catch (e) {
      setErro(e instanceof Error ? e.message : tr('Não desfez.'));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="mp-bloco mp-backup">
      <h3>
        <DatabaseBackup size={14} /> {tr('Backup da unidade')}
      </h3>
      <p className="mp-nota">
        {tr('Um arquivo com tudo de')} <b>{nome}</b>
        {tr(': clientes, conversas, funil, propostas, contratos, processos, financeiro, agenda e configurações. Chaves de API e senhas não vão no arquivo; fotos e áudios também não.')}
      </p>
      <div className="mp-acoes mp-acoes-esq">
        <a className="pg-btn" href="/api/backup-unidade/arquivo" download>
          <Download size={14} /> {tr('Baixar backup agora')}
        </a>
        <button className="pg-btn is-quieto" type="button" onClick={() => input.current?.click()} disabled={ocupado}>
          <Upload size={14} /> {tr('Restaurar de um arquivo')}
        </button>
        <input
          ref={input}
          type="file"
          accept=".zapflow-backup,application/gzip"
          hidden
          onChange={(e) => {
            setArquivo(e.target.files?.[0] || null);
            setFeito(null);
            setDesfeito(false);
            setErro('');
          }}
        />
      </div>

      {arquivo && (
        <form className="mp-backup-confirma" onSubmit={restaurar}>
          <p>
            <b>{tr('Isto troca todos os dados de {{nome}}', { nome })}</b> {tr('pelos do arquivo')} <i>{arquivo.name}</i> ({tamanho(arquivo.size)}).{' '}
            {tr('O que entrou depois do backup some. Antes de trocar, guardo uma cópia de agora para você poder voltar.')}
          </p>
          <label className="mp-campo">
            <span>{tr('Confirme com a sua senha')}</span>
            <input className="input" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
          </label>
          <div className="mp-acoes mp-acoes-esq">
            <button className="pg-btn is-perigo" type="submit" disabled={!senha || ocupado}>
              {ocupado ? tr('Restaurando…') : tr('Restaurar a unidade')}
            </button>
            <button className="pg-btn is-quieto" type="button" onClick={() => (setArquivo(null), input.current && (input.current.value = ''))}>
              {tr('Cancelar')}
            </button>
          </div>
        </form>
      )}

      {feito && (
        <div className="mp-backup-feito" role="status">
          <p>
            {desfeito ? (
              <>{tr('Voltou como estava antes da restauração.')}</>
            ) : (
              <>
                {tr('Restaurado: {{linhas}} registros em {{tabelas}} tabelas, do backup de {{data}}.', { linhas: feito.linhas.toLocaleString('pt-BR'), tabelas: feito.tabelas, data: quando(feito.feitoEm) })}
              </>
            )}
          </p>
          <div className="mp-acoes mp-acoes-esq">
            <button className="pg-btn" type="button" onClick={() => window.location.reload()}>
              {tr('Recarregar a tela')}
            </button>
            {!desfeito && (
              <button className="pg-btn is-quieto" type="button" onClick={desfazer} disabled={ocupado || !senha}>
                <RotateCcw size={14} /> {tr('Desfazer a restauração')}
              </button>
            )}
          </div>
        </div>
      )}
      {erro && (
        <p className="proposal-error" role="alert">
          {erro}
        </p>
      )}
    </section>
  );
}
