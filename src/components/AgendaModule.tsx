import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BuscaCliente } from './ui/BuscaCliente';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  History,
  Plus,
  RefreshCw,
  Settings,
  User,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import type { BootstrapData, MeetingItem } from '../types';
import { emitZapFlowSync } from '../lib/liveSync';
import { tr, dateLocale } from '../i18n';

interface AvailabilitySlot {
  start: string;
  end: string;
  time: string;
  available: boolean;
  conflictSource: string | null;
  conflictTitle: string | null;
}

interface Props {
  data: BootstrapData;
  initialContactId?: string;
  initialShowNew?: boolean;
  onConsumedShowNew?: () => void;
  reloadBootstrap: () => Promise<void>;
  toast: (msg: string) => void;
  openGoogleSettings: () => void;
}

export function AgendaModule({
  data,
  initialContactId = '',
  initialShowNew = false,
  onConsumedShowNew,
  reloadBootstrap,
  toast,
  openGoogleSettings,
}: Props) {
  const [calMonth, setCalMonth] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [availability, setAvailability] = useState<AvailabilitySlot[]>([]);
  const [availLoading, setAvailLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Drawer de criar / editar reunião
  const [drawerMode, setDrawerMode] = useState<'none' | 'create' | 'detail'>('none');
  const [selectedMeeting, setSelectedMeeting] = useState<MeetingItem | null>(null);
  const [meetingHistory, setMeetingHistory] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);

  // Form criar
  const [formContactId, setFormContactId] = useState(initialContactId || data.contacts[0]?.id || '');
  const [formAgentId, setFormAgentId] = useState(data.agents[0]?.id || '');
  const [formDealId, setFormDealId] = useState('');
  const [formTitle, setFormTitle] = useState('Reunião de alinhamento');
  const [formDate, setFormDate] = useState(() => `${new Date().toISOString().slice(0, 10)}T14:00`);
  const [formDuration, setFormDuration] = useState('30');
  const [formAttendees, setFormAttendees] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formCreateMeet, setFormCreateMeet] = useState(true);
  const [formManualMeet, setFormManualMeet] = useState('');
  const [formSendConfirm, setFormSendConfirm] = useState(true);

  // Form reagendar / cancelar
  const [reschedDate, setReschedDate] = useState('');
  const [reschedDuration, setReschedDuration] = useState('30');
  const [reschedTitle, setReschedTitle] = useState('');
  const [reschedNotes, setReschedNotes] = useState('');
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    if (initialContactId) setFormContactId(initialContactId);
  }, [initialContactId]);

  useEffect(() => {
    if (initialShowNew) {
      setDrawerMode('create');
      onConsumedShowNew?.();
    }
  }, [initialShowNew, onConsumedShowNew]);

  useEffect(() => {
    if (drawerMode === 'none') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerMode('none');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerMode]);

  const gcal = data.googleCalendar;

  const loadAvailability = useCallback(async (dayIso: string, dur = 30) => {
    setAvailLoading(true);
    try {
      const r = await fetch(`/api/meetings/availability?date=${encodeURIComponent(dayIso)}&duration=${dur}`);
      const out = await r.json();
      if (out.ok) setAvailability(out.slots || []);
    } catch {
      setAvailability([]);
    } finally {
      setAvailLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAvailability(selectedDay, Number(formDuration) || 30);
  }, [selectedDay, formDuration, data.meetings.length, loadAvailability]);

  const openMeetingDetail = async (m: MeetingItem) => {
    setSelectedMeeting(m);
    setReschedDate(m.scheduled_at.slice(0, 16));
    setReschedDuration(String(m.duration_minutes || 30));
    setReschedTitle(m.title);
    setReschedNotes(m.notes || '');
    setCancelReason('');
    setDrawerMode('detail');
    try {
      const r = await fetch(`/api/meetings/${m.id}/history`);
      const out = await r.json();
      if (out.ok) setMeetingHistory(out.history || []);
    } catch {
      setMeetingHistory([]);
    }
  };

  const handleSyncGoogle = async () => {
    setSyncing(true);
    try {
      const r = await fetch('/api/integrations/google-calendar/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const out = await r.json();
      if (!r.ok || !out.ok) {
        toast(out.error || tr('Falha na sincronização com Google Calendar.'));
      } else {
        await reloadBootstrap();
        await loadAvailability(selectedDay, Number(formDuration) || 30);
        emitZapFlowSync(['agenda', 'dashboard']);
        toast(tr('Google Calendar sincronizado: +{{novos}} novo(s), {{atualizados}} atualizado(s), {{cancelados}} cancelado(s).', { novos: out.created, atualizados: out.updated, cancelados: out.canceled }));
      }
    } catch {
      toast(tr('Erro ao sincronizar Google Calendar.'));
    } finally {
      setSyncing(false);
    }
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formContactId) {
      toast(tr('Selecione um cliente para agendar.'));
      return;
    }
    setSaving(true);
    try {
      const attendees = formAttendees
        .split(/[,;\n]/)
        .map((s) => s.trim())
        .filter((s) => s.includes('@'));
      const r = await fetch('/api/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact_id: formContactId,
          agent_id: formAgentId || null,
          deal_id: formDealId || null,
          title: formTitle.trim() || 'Reunião',
          scheduled_at: formDate,
          duration_minutes: Number(formDuration) || 30,
          attendees,
          notes: formNotes,
          create_meet: formCreateMeet,
          meet_url: formManualMeet.trim(),
          send_confirmation: formSendConfirm,
        }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) {
        toast(out.error || tr('Não foi possível agendar a reunião.'));
        return;
      }
      setSelectedDay(formDate.slice(0, 10));
      setDrawerMode('none');
      setFormNotes('');
      setFormManualMeet('');
      await reloadBootstrap();
      emitZapFlowSync(['agenda', 'kanban', 'dashboard']);
      if (out.googleSyncWarning) {
        toast(out.googleSyncWarning);
      } else if (out.meeting?.meet_url) {
        toast(tr('Reunião criada com link oficial do Google Meet.'));
      } else {
        toast(tr('Reunião agendada na Agenda.'));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleReschedule = async () => {
    if (!selectedMeeting) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/meetings/${selectedMeeting.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: reschedTitle.trim() || selectedMeeting.title,
          scheduled_at: reschedDate,
          duration_minutes: Number(reschedDuration) || 30,
          notes: reschedNotes,
        }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) {
        toast(out.error || tr('Erro ao reagendar.'));
        return;
      }
      setSelectedMeeting(out.meeting);
      setSelectedDay(reschedDate.slice(0, 10));
      await reloadBootstrap();
      emitZapFlowSync(['agenda', 'dashboard']);
      const hr = await fetch(`/api/meetings/${selectedMeeting.id}/history`);
      const ho = await hr.json();
      if (ho.ok) setMeetingHistory(ho.history || []);
      toast(out.linkChanged ? tr('Reagendada e novo link Google Meet atualizado.') : tr('Reunião reagendada (link preservado).'));
    } finally {
      setSaving(false);
    }
  };

  const handleMarkDone = async () => {
    if (!selectedMeeting) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/meetings/${selectedMeeting.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'done', send_notification: false }),
      });
      const out = await r.json();
      if (out.ok) {
        setSelectedMeeting(out.meeting);
        await reloadBootstrap();
        emitZapFlowSync(['agenda', 'dashboard']);
        toast(tr('Reunião marcada como realizada.'));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async () => {
    if (!selectedMeeting) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/meetings/${selectedMeeting.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: cancelReason }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) {
        toast(out.error || tr('Erro ao cancelar reunião.'));
        return;
      }
      setSelectedMeeting(out.meeting);
      await reloadBootstrap();
      emitZapFlowSync(['agenda', 'dashboard']);
      toast(tr('Reunião cancelada e sincronizada.'));
    } finally {
      setSaving(false);
    }
  };

  // Cálculo do calendário mensal + grade semanal
  const year = calMonth.getFullYear();
  const month = calMonth.getMonth();
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();
  const cells: { iso: string; day: number; inMonth: boolean }[] = [];
  for (let i = firstDow - 1; i >= 0; i--) {
    const d = prevMonthDays - i;
    const dt = new Date(year, month - 1, d);
    cells.push({ iso: dt.toISOString().slice(0, 10), day: d, inMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, month, d);
    cells.push({ iso: dt.toISOString().slice(0, 10), day: d, inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    const d = cells.length - firstDow - daysInMonth + 1;
    const dt = new Date(year, month + 1, d);
    cells.push({ iso: dt.toISOString().slice(0, 10), day: d, inMonth: false });
  }
  const monthLabel = calMonth.toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric' });
  const activeMeetings = useMemo(() => data.meetings.filter((m) => m.status !== 'canceled'), [data.meetings]);
  const dayMeetings = useMemo(
    () => data.meetings.filter((m) => m.scheduled_at.startsWith(selectedDay)),
    [data.meetings, selectedDay]
  );

  const selDateObj = new Date(`${selectedDay}T12:00:00`);
  const startOfWeek = new Date(selDateObj);
  startOfWeek.setDate(selDateObj.getDate() - selDateObj.getDay());
  const weekDays = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + idx);
    return {
      iso: d.toISOString().slice(0, 10),
      label: `${d.getDate()} · ${[tr('Dom'), tr('Seg'), tr('Ter'), tr('Qua'), tr('Qui'), tr('Sex'), tr('Sáb')][idx]}`,
    };
  });
  const hours = ['08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18'];

  return (
    <div className="miolo" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Faixa de status Google Calendar & Google Meet */}
      <div className="ag-status-bar">
        <div className="ag-status-left">
          <span className={`fin-status-dot tone-${gcal?.connected ? 'ok' : 'warn'}`}>
            {gcal?.connected
              ? tr('Google Calendar conectado · {{email}} ({{agenda}})', { email: gcal.email || '', agenda: gcal.selectedCalendarSummary })
              : tr('Agenda em modo local — conecte o Google Calendar em Conexões para gerar links oficiais do Google Meet')}
          </span>
          {gcal?.lastSyncAt && (
            <span className="ag-sync-meta mono">
              {tr('Última sync: {{hora}}', { hora: new Date(gcal.lastSyncAt).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' }) })}
            </span>
          )}
        </div>
        <div className="ag-status-actions">
          {gcal?.connected && (
            <button type="button" className="btn" disabled={syncing} onClick={handleSyncGoogle}>
              <RefreshCw size={13} /> {syncing ? tr('Sincronizando...') : tr('Sincronizar Google')}
            </button>
          )}
          <button type="button" className="btn btn-quieto" onClick={openGoogleSettings}>
            <Settings size={13} /> {gcal?.connected ? tr('Gerenciar Google Calendar') : tr('Conectar Google Calendar')}
          </button>
        </div>
      </div>

      <div className="agenda-layout">
        {/* Esquerda: Grade Semanal Horária */}
        <section className="semana-wrap">
          <div className="semana-topo">
            <div>
              <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.025em' }}>
                {weekDays[0].label.split(' · ')[0]}–{weekDays[6].label.split(' · ')[0]} {monthLabel}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--tinta-3)' }}>
                {tr('Clique em um horário livre para agendar ou em um compromisso para reagendar, ver histórico e link Meet.')}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  const prev = new Date(selDateObj);
                  prev.setDate(prev.getDate() - 7);
                  setSelectedDay(prev.toISOString().slice(0, 10));
                  setCalMonth(new Date(prev.getFullYear(), prev.getMonth(), 1));
                }}
                aria-label={tr('Semana anterior')}
              >
                <ChevronLeft size={16} />
              </button>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  const now = new Date();
                  setCalMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDay(now.toISOString().slice(0, 10));
                }}
              >
                {tr('Hoje')}
              </button>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  const next = new Date(selDateObj);
                  next.setDate(next.getDate() + 7);
                  setSelectedDay(next.toISOString().slice(0, 10));
                  setCalMonth(new Date(next.getFullYear(), next.getMonth(), 1));
                }}
                aria-label={tr('Próxima semana')}
              >
                <ChevronRight size={16} />
              </button>
              <button
                className="btn btn-acao"
                type="button"
                onClick={() => {
                  setFormDate(`${selectedDay}T14:00`);
                  setDrawerMode('create');
                }}
              >
                <Plus size={15} /> {tr('Nova reunião')}
              </button>
            </div>
          </div>

          <div className="semana-grade">
            <div className="semana-cab" style={{ cursor: 'default' }}>{tr('Hora')}</div>
            {weekDays.map((wd) => (
              <button
                key={wd.iso}
                type="button"
                className={`semana-cab ${wd.iso === selectedDay ? 'hoje' : ''}`}
                onClick={() => setSelectedDay(wd.iso)}
              >
                {wd.label}
              </button>
            ))}

            {hours.map((hh) => (
              <React.Fragment key={hh}>
                <div className="semana-hora">{hh}:00</div>
                {weekDays.map((wd, dayIdx) => {
                  const slotMeetings = activeMeetings.filter(
                    (m) => m.scheduled_at.startsWith(wd.iso) && m.scheduled_at.slice(11, 13) === hh
                  );
                  return (
                    <section
                      key={`${wd.iso}-${hh}`}
                      className="semana-cel"
                      onClick={() => {
                        setSelectedDay(wd.iso);
                        setFormDate(`${wd.iso}T${hh}:00`);
                        setDrawerMode('create');
                      }}
                    >
                      {slotMeetings.map((m, evIdx) => (
                        <button
                          key={m.id}
                          type="button"
                          className={`evento-bloco ev-${(dayIdx + evIdx) % 4} ${m.status === 'done' ? 'is-done' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openMeetingDetail(m);
                          }}
                        >
                          <strong style={{ lineHeight: 1.2 }}>{m.title}</strong>
                          <span style={{ fontSize: 11, opacity: 0.85 }}>{m.contact_name || tr('Sem cliente')}</span>
                          <span className="evento-pill-ok">
                            <Video size={11} /> {m.meet_url ? 'Meet' : tr('Agenda')} · {m.scheduled_at.slice(11, 16)}
                          </span>
                        </button>
                      ))}
                    </section>
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </section>

        {/* Direita: Mini-Calendário + Disponibilidade + Compromissos do Dia */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section className="cal-active-card">
            <div className="cal-topo">
              <div className="cal-mes">{monthLabel}</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="cal-nav-btn" type="button" onClick={() => setCalMonth(new Date(year, month - 1, 1))} aria-label={tr('Mês anterior')}>
                  <ChevronLeft size={16} />
                </button>
                <button className="cal-nav-btn" type="button" onClick={() => setCalMonth(new Date(year, month + 1, 1))} aria-label={tr('Próximo mês')}>
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>

            <div className="cal-grade">
              {Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + i).toLocaleDateString(dateLocale(), { weekday: 'narrow' })).map((w, i) => (
                <div key={i} className="cal-semana">{w}</div>
              ))}
              {cells.map((c) => {
                const items = activeMeetings.filter((m) => m.scheduled_at.startsWith(c.iso));
                return (
                  <button
                    key={c.iso}
                    type="button"
                    className={`cal-dia ${c.inMonth ? '' : 'fora'} ${items.length > 0 ? 'tem-evento' : ''} ${selectedDay === c.iso ? 'selecionado' : ''}`}
                    onClick={() => setSelectedDay(c.iso)}
                  >
                    <span className="cal-dia-num">{c.day}</span>
                    {items.length > 0 && <span className="cal-dia-ponto" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Disponibilidade do dia */}
          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>{tr('Horários disponíveis ({{dia}})', { dia: `${selectedDay.slice(8, 10)}/${selectedDay.slice(5, 7)}` })}</h3>
                <p>
                  {availLoading
                    ? tr('Verificando disponibilidade...')
                    : tr('{{livres}} livre(s) · {{ocupados}} ocupado(s)', { livres: availability.filter((s) => s.available).length, ocupados: availability.filter((s) => !s.available).length })}
                </p>
              </div>
            </div>
            <div className="ag-slots-grid">
              {availability.slice(0, 16).map((slot) => (
                <button
                  key={slot.start}
                  type="button"
                  disabled={!slot.available}
                  className={`ag-slot-btn mono ${slot.available ? 'is-free' : 'is-busy'}`}
                  title={slot.available ? tr('Agendar às {{hora}}', { hora: slot.time }) : tr('Ocupado: {{titulo}}', { titulo: (slot.conflictTitle === 'Ocupado no Google Calendar' ? tr('Ocupado no Google Calendar') : slot.conflictTitle) || tr('Compromisso') })}
                  onClick={() => {
                    setFormDate(slot.start);
                    setDrawerMode('create');
                  }}
                >
                  {slot.time}
                </button>
              ))}
            </div>
          </section>

          {/* Compromissos do dia */}
          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>{tr('Dia {{dia}}', { dia: `${selectedDay.slice(8, 10)}/${selectedDay.slice(5, 7)}` })}</h3>
                <p>{tr('{{count}} compromisso(s)', { count: dayMeetings.length })}</p>
              </div>
            </div>
            {dayMeetings.length === 0 ? (
              <div className="raia-vazia">{tr('Dia livre. Clique em um horário disponível para agendar.')}</div>
            ) : (
              <div className="trk-flat-list">
                {dayMeetings.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="fin-ops-row"
                    onClick={() => openMeetingDetail(m)}
                  >
                    <div>
                      <strong>{m.title}</strong>
                      <span>
                        {m.contact_name || tr('Sem cliente')} · {m.scheduled_at.slice(11, 16)} ({m.duration_minutes || 30}m)
                        {m.agent_name ? ` · ${m.agent_name}` : ''}
                      </span>
                    </div>
                    <span className={`fin-status-dot tone-${m.status === 'canceled' ? 'alerta' : m.status === 'done' ? 'ok' : 'warn'}`}>
                      {m.status === 'canceled' ? tr('Cancelada') : m.status === 'done' ? tr('Realizada') : m.meet_url ? 'Meet' : tr('Agendada')}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* DRAWER: CRIAR NOVA REUNIÃO */}
      {drawerMode === 'create' && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label={tr('Agendar reunião')} onClick={() => setDrawerMode('none')}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">{tr('AGENDA & GOOGLE MEET')}</span>
                <h3>{tr('Agendar reunião')}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label={tr('Fechar')} onClick={() => setDrawerMode('none')}>
                <X size={16} />
              </button>
            </div>

            <form className="proposal-fields" onSubmit={handleCreateMeeting}>
              <label>
                {tr('Cliente')}
                <BuscaCliente required clientes={data.contacts} valor={formContactId} onChange={(id) => setFormContactId(id)} />
              </label>

              <label>
                {tr('Assunto da reunião')}
                <input required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder={tr('Ex.: Apresentação de proposta')} />
              </label>

              <div className="sys-form-grid">
                <label>
                  {tr('Data e hora')}
                  <input required type="datetime-local" className="mono" value={formDate} onChange={(e) => setFormDate(e.target.value)} />
                </label>
                <label>
                  {tr('Duração')}
                  <select value={formDuration} onChange={(e) => setFormDuration(e.target.value)}>
                    <option value="15">{tr('{{n}} min', { n: 15 })}</option>
                    <option value="30">{tr('{{n}} min', { n: 30 })}</option>
                    <option value="45">{tr('{{n}} min', { n: 45 })}</option>
                    <option value="60">{tr('1 hora')}</option>
                    <option value="90">1h30</option>
                  </select>
                </label>
              </div>

              <div className="sys-form-grid">
                <label>
                  {tr('Agente responsável')}
                  <select value={formAgentId} onChange={(e) => setFormAgentId(e.target.value)}>
                    <option value="">{tr('Sem agente vinculado')}</option>
                    {data.agents.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {tr('Pedido / Negociação (opcional)')}
                  <select value={formDealId} onChange={(e) => setFormDealId(e.target.value)}>
                    <option value="">{tr('Nenhum')}</option>
                    {data.orders.map((o) => (
                      <option key={o.id} value={o.id}>{o.customer_name} · {o.item_name}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label>
                {tr('Convidados (e-mails separados por vírgula)')}
                <input value={formAttendees} onChange={(e) => setFormAttendees(e.target.value)} placeholder={tr('cliente@empresa.com, socio@empresa.com')} />
              </label>

              <label>
                {tr('Observações / pauta')}
                <textarea rows={2} value={formNotes} onChange={(e) => setFormNotes(e.target.value)} placeholder={tr('Pontos principais da conversa...')} />
              </label>

              {gcal?.connected ? (
                <label className="trk-check-row">
                  <input type="checkbox" checked={formCreateMeet} onChange={(e) => setFormCreateMeet(e.target.checked)} />
                  {tr('Gerar link oficial do Google Meet automaticamente via Google Calendar')}
                </label>
              ) : (
                <div className="ag-info-note">
                  <span>{tr('Google Calendar não conectado — nenhum link fictício será inventado. Conecte em Conexões ou informe um link manual abaixo.')}</span>
                  <input value={formManualMeet} onChange={(e) => setFormManualMeet(e.target.value)} placeholder={tr('Link de vídeo opcional (https://meet.google.com/...)')} />
                </div>
              )}

              <label className="trk-check-row">
                <input type="checkbox" checked={formSendConfirm} onChange={(e) => setFormSendConfirm(e.target.checked)} />
                {tr('Enviar confirmação automática no WhatsApp ({{estado}})', { estado: data.whatsapp.status === 'connected' ? tr('WhatsApp online') : tr('WhatsApp desconectado') })}
              </label>

              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setDrawerMode('none')}>{tr('Cancelar')}</button>
                <button type="submit" className="btn btn-acao" disabled={saving}>
                  <Calendar size={14} /> {saving ? tr('Agendando...') : tr('Confirmar agendamento')}
                </button>
              </div>
            </form>
          </section>
        </aside>
      )}

      {/* DRAWER: DETALHES, REAGENDAMENTO, CANCELAMENTO E HISTÓRICO */}
      {drawerMode === 'detail' && selectedMeeting && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label={tr('Detalhes da reunião')} onClick={() => setDrawerMode('none')}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">
                  {selectedMeeting.google_event_id ? tr('SINCRONIZADO COM GOOGLE CALENDAR') : tr('COMPROMISSO LOCAL')}
                </span>
                <h3>{selectedMeeting.title}</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label={tr('Fechar')} onClick={() => setDrawerMode('none')}>
                <X size={16} />
              </button>
            </div>

            <div className="proposal-fields">
              <ul className="trk-cov-list">
                <li>
                  <span><User size={12} /> {tr('Cliente')}</span>
                  <strong>{selectedMeeting.contact_name || '—'}</strong>
                </li>
                <li>
                  <span><Clock size={12} /> {tr('Horário')}</span>
                  <strong className="mono">
                    {tr('{{data}} às {{hora}}', { data: `${selectedMeeting.scheduled_at.slice(8, 10)}/${selectedMeeting.scheduled_at.slice(5, 7)}/${selectedMeeting.scheduled_at.slice(0, 4)}`, hora: selectedMeeting.scheduled_at.slice(11, 16) })} ({selectedMeeting.duration_minutes || 30}m)
                  </strong>
                </li>
                <li>
                  <span>{tr('Status')}</span>
                  <strong className={`fin-status-dot tone-${selectedMeeting.status === 'canceled' ? 'alerta' : selectedMeeting.status === 'done' ? 'ok' : 'warn'}`}>
                    {selectedMeeting.status === 'canceled' ? tr('Cancelada') : selectedMeeting.status === 'done' ? tr('Realizada') : tr('Agendada')}
                  </strong>
                </li>
                {selectedMeeting.agent_name && (
                  <li><span>{tr('Agente')}</span><strong>{selectedMeeting.agent_name}</strong></li>
                )}
                <li>
                  <span><Video size={12} /> Google Meet</span>{/* i18n-ignore */}
                  {selectedMeeting.meet_url ? (
                    <a href={selectedMeeting.meet_url} target="_blank" rel="noreferrer" className="btn btn-quieto" style={{ minHeight: 28, padding: '2px 8px' }}>
                      {tr('Abrir Meet')} <ExternalLink size={12} />
                    </a>
                  ) : (
                    <strong style={{ color: 'var(--tinta-3)' }}>{tr('Indisponível (sem link gerado)')}</strong>
                  )}
                </li>
                {(selectedMeeting.attendees || []).length > 0 && (
                  <li>
                    <span><Users size={12} /> {tr('Participantes')}</span>
                    <strong>{(selectedMeeting.attendees || []).map((a) => a.email).join(', ')}</strong>
                  </li>
                )}
              </ul>

              {selectedMeeting.status === 'scheduled' && (
                <>
                  <h4 className="fin-subhead">{tr('Reagendar ou editar')}</h4>
                  <label>
                    {tr('Assunto')}
                    <input value={reschedTitle} onChange={(e) => setReschedTitle(e.target.value)} />
                  </label>
                  <div className="sys-form-grid">
                    <label>
                      {tr('Nova data e hora')}
                      <input type="datetime-local" className="mono" value={reschedDate} onChange={(e) => setReschedDate(e.target.value)} />
                    </label>
                    <label>
                      {tr('Duração (min)')}
                      <select value={reschedDuration} onChange={(e) => setReschedDuration(e.target.value)}>
                        <option value="15">{tr('{{n}} min', { n: 15 })}</option>
                        <option value="30">{tr('{{n}} min', { n: 30 })}</option>
                        <option value="45">{tr('{{n}} min', { n: 45 })}</option>
                        <option value="60">{tr('{{n}} min', { n: 60 })}</option>
                        <option value="90">{tr('{{n}} min', { n: 90 })}</option>
                      </select>
                    </label>
                  </div>
                  <label>
                    {tr('Observações')}
                    <textarea rows={2} value={reschedNotes} onChange={(e) => setReschedNotes(e.target.value)} />
                  </label>

                  <div className="proposal-drawer-actions">
                    <button type="button" className="btn btn-acao" disabled={saving} onClick={handleReschedule}>
                      {tr('Salvar / Reagendar')}
                    </button>
                    <button type="button" className="btn" disabled={saving} onClick={handleMarkDone}>
                      <CheckCircle2 size={14} /> {tr('Concluir')}
                    </button>
                  </div>

                  <h4 className="fin-subhead">{tr('Cancelar compromisso')}</h4>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="input"
                      placeholder={tr('Motivo do cancelamento (opcional)')}
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                    />
                    <button type="button" className="btn" disabled={saving} onClick={handleCancel}>
                      <XCircle size={14} /> {tr('Cancelar')}
                    </button>
                  </div>
                </>
              )}

              <h4 className="fin-subhead"><History size={12} /> {tr('Histórico de alterações')}</h4>
              {meetingHistory.length === 0 ? (
                <p className="cli-d-muted">{tr('Sem registros adicionais.')}</p>
              ) : (
                <div className="trk-flat-list">
                  {meetingHistory.map((h) => (
                    <div key={h.id} className="trk-flat-item">
                      <div className="trk-flat-main">
                        <strong>{h.summary || h.action}</strong>
                        <span>{h.actor} · {h.action}</span>
                      </div>
                      <span className="mono" style={{ fontSize: 11, color: 'var(--tinta-3)', whiteSpace: 'nowrap' }}>
                        {String(h.created_at || '').slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </aside>
      )}
    </div>
  );
}
