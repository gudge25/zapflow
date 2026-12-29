import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Copy, ExternalLink, RefreshCw, Unlink } from 'lucide-react';
import type { GoogleCalendarStatus } from '../types';
import { emitZapFlowSync } from '../lib/liveSync';
import { copyToClipboard } from '../lib/clipboard';
import { tr } from '../i18n';

interface Props {
  initialStatus?: GoogleCalendarStatus;
  refreshBootstrap: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function GoogleCalendarConnectionPanel({ initialStatus, refreshBootstrap, onToast }: Props) {
  const [status, setStatus] = useState<GoogleCalendarStatus | null>(initialStatus || null);
  const [clientId, setClientId] = useState(initialStatus?.clientId || '');
  const [clientSecret, setClientSecret] = useState('');
  const [redirectUri, setRedirectUri] = useState(initialStatus?.redirectUri || '');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const r = await fetch('/api/integrations/google-calendar/status');
      const out = await r.json();
      if (out.ok) {
        setStatus(out);
        setClientId(out.clientId || '');
        setRedirectUri(out.redirectUri || '');
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadStatus();
    const params = new URLSearchParams(window.location.search);
    if (params.get('gcal') === 'connected') {
      onToast(tr('Conta Google Calendar conectada com sucesso!'));
      refreshBootstrap();
    } else if (params.get('gcal') === 'error') {
      onToast(tr('Erro na conexão Google: {{motivo}}', { motivo: params.get('reason') || tr('autorização cancelada') }));
    }
  }, [loadStatus, onToast, refreshBootstrap]);

  const auto = status?.automation;

  const saveConfig = async (extraAutomation?: Partial<GoogleCalendarStatus['automation']>) => {
    setSaving(true);
    try {
      const r = await fetch('/api/integrations/google-calendar/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: clientId.trim(),
          clientSecret: clientSecret.trim() || undefined,
          redirectUri: redirectUri.trim(),
          automation: extraAutomation ? { ...(auto || {}), ...extraAutomation } : auto,
        }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) {
        onToast(out.error || tr('Erro ao salvar configuração Google Calendar.'));
      } else {
        setStatus(out);
        setClientSecret('');
        await refreshBootstrap();
        emitZapFlowSync(['agenda', 'connections']);
        onToast(tr('Configuração do Google Calendar salva.'));
      }
    } finally {
      setSaving(false);
    }
  };

  const startOAuth = async () => {
    try {
      const r = await fetch('/api/integrations/google-calendar/auth-url');
      const out = await r.json();
      if (!r.ok || !out.ok || !out.url) {
        onToast(out.error || tr('Informe Client ID e Client Secret antes de conectar.'));
        return;
      }
      window.open(out.url, '_self');
    } catch {
      onToast(tr('Não foi possível iniciar o fluxo OAuth2 do Google.'));
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const r = await fetch('/api/integrations/google-calendar/test', { method: 'POST' });
      const out = await r.json();
      if (out.ok) {
        setTestResult({ ok: true, msg: tr('Conectado a "{{calendario}}" ({{fuso}}) · {{ms}}ms', { calendario: out.calendarSummary, fuso: out.timeZone, ms: out.ms }) });
        onToast(tr('Integração Google Calendar validada!'));
      } else {
        setTestResult({ ok: false, msg: out.error || tr('Falha ao testar integração.') });
      }
    } finally {
      setTesting(false);
    }
  };

  const syncNow = async () => {
    setSyncing(true);
    try {
      const r = await fetch('/api/integrations/google-calendar/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const out = await r.json();
      if (out.ok) {
        await Promise.all([loadStatus(), refreshBootstrap()]);
        emitZapFlowSync(['agenda']);
        onToast(tr('Sincronizado: +{{novos}} novo(s), {{atualizados}} atualizado(s), {{cancelados}} cancelado(s).', { novos: out.created, atualizados: out.updated, cancelados: out.canceled }));
      } else {
        onToast(out.error || tr('Falha ao sincronizar Google Calendar.'));
      }
    } finally {
      setSyncing(false);
    }
  };

  const disconnect = async () => {
    const r = await fetch('/api/integrations/google-calendar/disconnect', { method: 'POST' });
    const out = await r.json();
    if (out.ok) {
      setStatus(out);
      setTestResult(null);
      await refreshBootstrap();
      emitZapFlowSync(['agenda', 'connections']);
      onToast(tr('Conta Google Calendar desconectada. Você pode reconectar quando quiser.'));
    }
  };

  const selectCal = async (calendarId: string) => {
    const r = await fetch('/api/integrations/google-calendar/select-calendar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ calendarId }),
    });
    const out = await r.json();
    if (out.ok) {
      setStatus(out);
      await refreshBootstrap();
      emitZapFlowSync(['agenda']);
      onToast(tr('Calendário ativo alterado para {{calendario}}.', { calendario: out.selectedCalendarSummary }));
    }
  };

  return (
    <div className="sys-native-box" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="sys-native-row">
        <div>
          <strong>{tr('Status do Google Calendar & Google Meet')}</strong>
          <p>
            {status?.connected
              ? tr('Conectado como {{conta}} · Calendário ativo: {{calendario}}', { conta: status.email || tr('conta Google'), calendario: status.selectedCalendarSummary })
              : status?.configured
                ? tr('Credenciais OAuth salvas — clique em "Conectar conta Google" para autorizar acesso ao calendário.')
                : tr('Informe o Client ID e Client Secret do Google Cloud Console (Google Calendar API ativada).')}
          </p>
        </div>
        <div className="sys-detail-actions">
          {!status?.connected ? (
            <button type="button" className="btn btn-acao" disabled={!status?.configured} onClick={startOAuth}>
              <ExternalLink size={14} /> {tr('Conectar conta Google')}
            </button>
          ) : (
            <>
              <button type="button" className="btn" disabled={testing} onClick={testConnection}>
                <CheckCircle2 size={14} /> {testing ? tr('Testando...') : tr('Testar integração')}
              </button>
              <button type="button" className="btn" disabled={syncing} onClick={syncNow}>
                <RefreshCw size={14} /> {syncing ? tr('Sincronizando...') : tr('Sincronizar')}
              </button>
              <button type="button" className="btn" onClick={startOAuth}>
                <Calendar size={14} /> {tr('Reconectar')}
              </button>
              <button type="button" className="btn btn-perigo" onClick={disconnect}>
                <Unlink size={14} /> {tr('Desconectar')}
              </button>
            </>
          )}
        </div>
      </div>

      {testResult && (
        <div className={testResult.ok ? 'ag-test-ok' : 'proposal-error'}>
          {testResult.msg}
        </div>
      )}

      {/* Seleção de calendário quando conectado */}
      {status?.connected && (
        <div className="sys-form-grid">
          <div className="ag-field">
            <label className="rotulo">{tr('Calendário sincronizado')}</label>
            <select
              className="select"
              value={status.selectedCalendarId}
              onChange={(e) => selectCal(e.target.value)}
            >
              {(status.calendars?.length
                ? status.calendars
                : [{ id: 'primary', summary: tr('Calendário principal') }]
              ).map((cal) => (
                <option key={cal.id} value={cal.id}>
                  {cal.summary} {cal.primary ? tr('(Principal)') : ''}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                const r = await fetch('/api/integrations/google-calendar/calendars');
                const out = await r.json();
                if (out.ok) {
                  await loadStatus();
                  onToast(tr('{{count}} calendário(s) carregado(s).', { count: out.calendars.length }));
                } else {
                  onToast(out.error || tr('Falha ao listar calendários.'));
                }
              }}
            >
              <RefreshCw size={13} /> {tr('Atualizar calendários')}
            </button>
          </div>
        </div>
      )}

      {/* Credenciais OAuth2 oficiais */}
      <div className="sys-form-grid">
        <div className="ag-field">
          <label className="rotulo">OAuth Client ID (Google Cloud)</label>{/* i18n-ignore */}
          <input
            className="input"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            placeholder="xxxx.apps.googleusercontent.com" // i18n-ignore
          />
        </div>
        <div className="ag-field">
          <label className="rotulo">OAuth Client Secret {status?.hasClientSecret ? tr('(salvo e cifrado)') : ''}</label>{/* i18n-ignore */}
          <input
            className="input"
            type="password"
            value={clientSecret}
            onChange={(e) => setClientSecret(e.target.value)}
            placeholder={status?.hasClientSecret ? tr('•••••••• (deixe vazio para manter)') : 'GOCSPX-...'}
          />
        </div>
      </div>

      <div className="sys-webhook-bar">
        <span>Redirect URI (Google Cloud)</span>{/* i18n-ignore */}
        <code className="mono">{redirectUri || status?.redirectUri || 'http://127.0.0.1:4180/api/integrations/google-calendar/callback'}</code>
        <button
          type="button"
          className="btn btn-quieto"
          onClick={async () => {
            const ok = await copyToClipboard(redirectUri || status?.redirectUri || '');
            onToast(ok ? tr('Redirect URI copiada') : tr('Não foi possível copiar'));
          }}
        >
          <Copy size={13} /> {tr('Copiar')}
        </button>
      </div>

      {/* Regras de automação e permissões de agentes */}
      {auto && (
        <div className="ag-auto-grid">
          <div className="ag-auto-col">
            <h4 className="fin-subhead">{tr('Automação da Agenda & WhatsApp')}</h4>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.autoCreateMeet}
                onChange={(e) => saveConfig({ autoCreateMeet: e.target.checked })}
              />
              {tr('Criar link Google Meet automaticamente')}
            </label>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.autoSendConfirmation}
                onChange={(e) => saveConfig({ autoSendConfirmation: e.target.checked })}
              />
              {tr('Enviar confirmação automática no WhatsApp')}
            </label>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.autoSendReschedule}
                onChange={(e) => saveConfig({ autoSendReschedule: e.target.checked })}
              />
              {tr('Comunicar reagendamento e novo link')}
            </label>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.autoSendCancel}
                onChange={(e) => saveConfig({ autoSendCancel: e.target.checked })}
              />
              {tr('Comunicar cancelamento ao cliente')}
            </label>
          </div>

          <div className="ag-auto-col">
            <h4 className="fin-subhead">{tr('Permissões de Agentes & Horário Comercial')}</h4>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.allowAgentsReadAvailability}
                onChange={(e) => saveConfig({ allowAgentsReadAvailability: e.target.checked })}
              />
              {tr('Agentes podem consultar disponibilidade')}
            </label>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.allowAgentsSchedule}
                onChange={(e) => saveConfig({ allowAgentsSchedule: e.target.checked })}
              />
              {tr('Agentes podem criar agendamentos')}
            </label>
            <label className="trk-check-row">
              <input
                type="checkbox"
                checked={auto.allowAgentsReschedule}
                onChange={(e) => saveConfig({ allowAgentsReschedule: e.target.checked })}
              />
              {tr('Agentes podem reagendar reuniões')}
            </label>
            <div className="sys-form-grid" style={{ marginTop: 6 }}>
              <div className="ag-field">
                <label className="rotulo">{tr('Início expediente')}</label>
                <input
                  type="time"
                  className="input mono"
                  value={auto.workHoursStart}
                  onChange={(e) => saveConfig({ workHoursStart: e.target.value })}
                />
              </div>
              <div className="ag-field">
                <label className="rotulo">{tr('Fim expediente')}</label>
                <input
                  type="time"
                  className="input mono"
                  value={auto.workHoursEnd}
                  onChange={(e) => saveConfig({ workHoursEnd: e.target.value })}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="sys-detail-actions">
        <button type="button" className="btn btn-acao" disabled={saving} onClick={() => saveConfig()}>
          {saving ? tr('Salvando...') : tr('Salvar credenciais OAuth')}
        </button>
      </div>
    </div>
  );
}
