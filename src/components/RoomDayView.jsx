import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabaseClient';
import { formatDateISO, formatDateIT } from '../engine/scheduling';
import { printPatientReminderA4, printRoomDayListA4 } from '../engine/printA4';
import RescheduleModal from './RescheduleModal';

function formatDurationMinutes(startIso, endIso) {
  if (!startIso || !endIso) return null;
  const diffMs = new Date(endIso).getTime() - new Date(startIso).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return null;
  return Math.max(1, Math.round(diffMs / 60000));
}

export default function RoomDayView({
  room,
  profile,
  initialDate = null,
  onBookFollowUp,
  onOpenWalkIn,
  onRefreshData,
}) {
  const [selectedDate, setSelectedDate] = useState(initialDate || formatDateISO(new Date()));
  const [appointments, setAppointments] = useState([]);
  const [allDeptClinics, setAllDeptClinics] = useState(room?.clinics || []);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);

  const [pendingAction, setPendingAction] = useState(null);
  const [savingAction, setSavingAction] = useState(false);
  const [rescheduleAppt, setRescheduleAppt] = useState(null);

  const isCEO = profile?.role === 'CEO' || profile?.role === 'Admin';
  const isNurseMaster = profile?.role === 'Infermiere Master';
  const canInsertWalkIn = isCEO || isNurseMaster;
  const canDeleteAppt = isCEO || isNurseMaster || profile?.role === 'Medico Master';

  useEffect(() => {
    if (initialDate) setSelectedDate(initialDate);
  }, [initialDate]);

  useEffect(() => {
    const deptId = room?.clinics?.[0]?.department_id || profile?.department_id;
    if (!deptId) {
      setAllDeptClinics(room?.clinics || []);
      return;
    }
    supabase
      .from('clinics')
      .select('*')
      .eq('department_id', deptId)
      .eq('active', true)
      .order('grid_position', { ascending: true })
      .then(({ data }) => {
        if (data && data.length > 0) setAllDeptClinics(data);
        else setAllDeptClinics(room?.clinics || []);
      });
  }, [room, profile]);

  useEffect(() => {
    loadAppointments();

    const channel = supabase
      .channel(`room-live-${room.id}-${selectedDate}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'appointments' },
        () => {
          loadAppointments(false);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [room.id, selectedDate]);

  async function loadAppointments(showLoader = true) {
    if (!room?.clinicIds || room.clinicIds.length === 0) {
      setAppointments([]);
      setLoading(false);
      return;
    }
    if (showLoader) setLoading(true);

    const { data } = await supabase
      .from('appointments')
      .select('*, clinics(id, name, color, patient_instructions, booking_contact_info)')
      .in('clinic_id', room.clinicIds)
      .eq('appointment_date', selectedDate)
      .order('appointment_time', { ascending: true });

    setAppointments(data || []);
    setLoading(false);
  }

  function shiftDay(delta) {
    const d = new Date(selectedDate + 'T00:00:00');
    d.setDate(d.getDate() + delta);
    setSelectedDate(formatDateISO(d));
    setExpandedId(null);
    setPendingAction(null);
  }

  async function handleCallPatient(appt) {
    setSavingAction(true);
    const nowIso = new Date().toISOString();

    const stillOpenInRoom = appointments.filter(
      (a) => a.id !== appt.id && a.visit_status === 'in_visit'
    );
    if (stillOpenInRoom.length > 0) {
      const openIds = stillOpenInRoom.map((a) => a.id);
      await supabase
        .from('appointments')
        .update({
          visit_status: 'completed',
          completed_at: nowIso,
          visit_outcome: 'Conclusa (chiamata successivo)',
        })
        .in('id', openIds);
    }

    await supabase
      .from('appointments')
      .update({
        visit_status: 'in_visit',
        called_at: nowIso,
        called_by: profile?.id || null,
        completed_at: null,
        visit_outcome: null,
      })
      .eq('id', appt.id);

    setAppointments((prev) =>
      prev.map((a) => {
        if (a.id === appt.id) {
          return {
            ...a,
            visit_status: 'in_visit',
            called_at: nowIso,
            called_by: profile?.id || null,
            completed_at: null,
            visit_outcome: null,
          };
        }
        if (a.visit_status === 'in_visit') {
          return {
            ...a,
            visit_status: 'completed',
            completed_at: nowIso,
            visit_outcome: 'Conclusa (chiamata successivo)',
          };
        }
        return a;
      })
    );
    setSavingAction(false);
    if (onRefreshData) onRefreshData();
  }

  async function handleCompleteVisit(appt, outcomeLabel, openFollowUpAfter = false) {
    setSavingAction(true);
    const nowIso = new Date().toISOString();
    const effectiveCalledAt = appt.called_at || nowIso;

    await supabase
      .from('appointments')
      .update({
        visit_status: 'completed',
        called_at: effectiveCalledAt,
        called_by: appt.called_by || profile?.id || null,
        completed_at: nowIso,
        visit_outcome: outcomeLabel,
      })
      .eq('id', appt.id);

    setAppointments((prev) =>
      prev.map((a) =>
        a.id === appt.id
          ? {
              ...a,
              visit_status: 'completed',
              called_at: effectiveCalledAt,
              called_by: appt.called_by || profile?.id || null,
              completed_at: nowIso,
              visit_outcome: outcomeLabel,
            }
          : a
      )
    );
    setExpandedId(null);
    setSavingAction(false);
    if (onRefreshData) onRefreshData();

    if (openFollowUpAfter && onBookFollowUp) {
      onBookFollowUp(appt);
    }
  }

  async function handleMarkNoShow(appt) {
    setSavingAction(true);
    const nowIso = new Date().toISOString();

    await supabase
      .from('appointments')
      .update({
        visit_status: 'no_show',
        completed_at: nowIso,
        visit_outcome: 'Assente (No-show)',
      })
      .eq('id', appt.id);

    setAppointments((prev) =>
      prev.map((a) =>
        a.id === appt.id
          ? {
              ...a,
              visit_status: 'no_show',
              completed_at: nowIso,
              visit_outcome: 'Assente (No-show)',
            }
          : a
      )
    );
    setExpandedId(null);
    setSavingAction(false);
    if (onRefreshData) onRefreshData();
  }

  async function handleReturnToWaiting(appt) {
    setSavingAction(true);
    const nextStatus = appt.arrival_number ? 'arrived' : 'expected';

    await supabase
      .from('appointments')
      .update({
        visit_status: nextStatus,
        called_at: null,
        completed_at: null,
        visit_outcome: null,
      })
      .eq('id', appt.id);

    setAppointments((prev) =>
      prev.map((a) =>
        a.id === appt.id
          ? {
              ...a,
              visit_status: nextStatus,
              called_at: null,
              completed_at: null,
              visit_outcome: null,
            }
          : a
      )
    );
    setSavingAction(false);
    if (onRefreshData) onRefreshData();
  }

  async function confirmPendingAction(appt) {
    if (!pendingAction) return;
    setSavingAction(true);

    const field = pendingAction.action;
    const newValue = !appt[field];

    await supabase
      .from('appointments')
      .update({ [field]: newValue })
      .eq('id', appt.id);

    setAppointments((prev) =>
      prev.map((a) => (a.id === appt.id ? { ...a, [field]: newValue } : a))
    );

    if (field === 'missing_impegnativa' && newValue && appt.created_by) {
      const activityName = appt.clinics?.name || room.name;
      const patientFullName = `${appt.patient_last_name} ${appt.patient_first_name}`;
      const alertMsg = `Devi fare impegnativa per ${activityName} per il sig. ${patientFullName} (visita del ${formatDateIT(appt.appointment_date)})`;

      await supabase.from('alerts').insert({
        sender_id: profile.id,
        recipient_id: appt.created_by,
        patient_name: patientFullName,
        alert_type: 'Impegnativa mancante',
        message: alertMsg,
      });

      supabase.functions
        .invoke('send-alert-email', {
          body: {
            recipient_id: appt.created_by,
            patient_name: patientFullName,
            alert_type: 'Impegnativa mancante',
            message: alertMsg,
          },
        })
        .catch(() => {});
    }

    setPendingAction(null);
    setSavingAction(false);
    if (onRefreshData) onRefreshData();
  }

  async function handleDelete(apptId) {
    if (!window.confirm('Eliminare questa prenotazione?')) return;
    await supabase.from('appointments').delete().eq('id', apptId);
    setAppointments((prev) => prev.filter((a) => a.id !== apptId));
    if (onRefreshData) onRefreshData();
  }

  const completedCount = appointments.filter((a) => a.visit_status === 'completed').length;
  const noShowCount = appointments.filter((a) => a.visit_status === 'no_show').length;

  return (
    <div>
      {rescheduleAppt && (
        <RescheduleModal
          appointment={rescheduleAppt}
          clinics={allDeptClinics}
          onClose={() => setRescheduleAppt(null)}
          onRescheduled={() => {
            loadAppointments(false);
            if (onRefreshData) onRefreshData();
          }}
        />
      )}

      <div className="up-card" style={{ borderTop: `5px solid ${room.color || '#2563eb'}` }}>
        <div className="patient-header" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
          <div>
            <h3 style={{ margin: 0 }}>{room.name}</h3>
            <span className="up-muted">
              {appointments.length} {appointments.length === 1 ? 'paziente' : 'pazienti'}
              {completedCount > 0 ? ` • ${completedCount} concluse` : ''}
              {noShowCount > 0 ? ` • ${noShowCount} assenti` : ''}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="up-btn outline"
              onClick={() =>
                printRoomDayListA4({
                  roomName: room.name,
                  dateISO: selectedDate,
                  appointments,
                })
              }
              style={{ padding: '8px 12px', fontSize: 13 }}
              title="Stampa su foglio A4 l'elenco pazienti della giornata"
            >
              🖨️ Stampa Lista A4
            </button>

            {canInsertWalkIn && (
              <button
                type="button"
                className="up-btn danger"
                onClick={() => onOpenWalkIn(room)}
                style={{ padding: '8px 12px', fontSize: 13 }}
              >
                + Inserimento Estemporaneo
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" className="up-btn outline" onClick={() => shiftDay(-1)}>
            &larr;
          </button>
          <input
            type="date"
            className="up-input"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            style={{ textAlign: 'center', fontWeight: 600 }}
          />
          <button type="button" className="up-btn outline" onClick={() => shiftDay(1)}>
            &rarr;
          </button>
        </div>
      </div>

      {loading && (
        <p className="up-muted" style={{ textAlign: 'center' }}>
          Caricamento pazienti della stanza...
        </p>
      )}

      {!loading && appointments.length === 0 && (
        <div className="up-card" style={{ textAlign: 'center' }}>
          <p className="up-muted">
            Nessun paziente programmato in {room.name} per il {formatDateIT(selectedDate)}.
          </p>
        </div>
      )}

      {!loading &&
        appointments.map((appt) => {
          const isOpen = expandedId === appt.id;
          const isPendingThis = pendingAction?.apptId === appt.id;
          const isArrived = appt.visit_status === 'arrived';
          const isInVisit = appt.visit_status === 'in_visit';
          const isCompleted = appt.visit_status === 'completed';
          const isNoShow = appt.visit_status === 'no_show';
          const activityColor = appt.clinics?.color || '#ea580c';
          const activityName = appt.clinics?.name || 'Prestazione';
          const durationMin = isCompleted
            ? formatDurationMinutes(appt.called_at, appt.completed_at)
            : null;

          return (
            <div
              key={appt.id}
              className={`patient-row ${isArrived ? 'is-arrived' : ''} ${
                isInVisit ? 'is-in-visit' : ''
              }`}
              style={{
                opacity: isCompleted || isNoShow ? 0.68 : 1,
                borderColor: isNoShow ? 'rgba(239, 68, 68, 0.35)' : undefined,
              }}
            >
              <div
                className="patient-header"
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  setExpandedId(isOpen ? null : appt.id);
                  setPendingAction(null);
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  {appt.arrival_number && !isCompleted && !isNoShow ? (
                    <span className={`arrival-number-badge ${isInVisit ? 'green' : ''}`}>
                      N° {appt.arrival_number}
                    </span>
                  ) : null}

                  <span className="patient-time">{appt.appointment_time.slice(0, 5)}</span>

                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong
                        style={{
                          textDecoration: isNoShow ? 'line-through' : 'none',
                        }}
                      >
                        {appt.patient_last_name} {appt.patient_first_name}
                      </strong>
                      <span
                        className="clinic-color-pill"
                        style={{ backgroundColor: activityColor }}
                      >
                        {activityName}
                      </span>
                    </div>

                    {appt.notes && (
                      <div className="up-muted" style={{ fontSize: 12, marginTop: 2 }}>
                        {appt.notes}
                      </div>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    flexShrink: 0,
                    flexWrap: 'wrap',
                    justifyContent: 'flex-end',
                  }}
                >
                  <div className="patient-tags">
                    {isInVisit && <span className="tag done">In visita</span>}
                    {isArrived && <span className="tag warn">Arrivato</span>}
                    {isCompleted && (
                      <span className="tag done">
                        ✓ Conclusa{durationMin ? ` (${durationMin} min)` : ''}
                      </span>
                    )}
                    {isNoShow && <span className="tag extra">Assente</span>}
                    {appt.is_extra_slot && <span className="tag extra">EXTRA</span>}
                    {appt.missing_impegnativa && <span className="tag warn">No impegnativa</span>}
                  </div>

                  {!isCompleted && (
                    <button
                      type="button"
                      className="followup-pill-btn"
                      style={{
                        borderColor: 'rgba(96, 165, 250, 0.65)',
                        color: '#93c5fd',
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setRescheduleAppt(appt);
                      }}
                      title="Sposta questo appuntamento ad un'altra data o orario"
                    >
                      ⇄ Sposta
                    </button>
                  )}

                  <button
                    type="button"
                    className="followup-pill-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onBookFollowUp(appt);
                    }}
                    title="Prenota controllo o esame successivo per questo paziente"
                  >
                    ↻ Controllo
                  </button>
                </div>
              </div>

              {isOpen && (
                <div
                  style={{
                    borderTop: '1px solid rgba(255,255,255,0.08)',
                    paddingTop: 10,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  {(appt.patient_dob || appt.patient_phone || appt.visit_outcome) && (
                    <div className="up-muted" style={{ fontSize: 13 }}>
                      {appt.patient_dob && <span>Nato il: {formatDateIT(appt.patient_dob)} </span>}
                      {appt.patient_phone && <span>• Tel: {appt.patient_phone} </span>}
                      {appt.visit_outcome && (
                        <span style={{ color: '#fde047', fontWeight: 600 }}>
                          • Esito: {appt.visit_outcome}
                        </span>
                      )}
                    </div>
                  )}

                  {!isInVisit && !isCompleted && !isNoShow && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="up-btn success"
                        style={{ flex: 2, minWidth: 180 }}
                        disabled={savingAction}
                        onClick={() => handleCallPatient(appt)}
                      >
                        {appt.arrival_number
                          ? `Chiama in visita (N° ${appt.arrival_number})`
                          : 'Chiama in visita'}
                      </button>

                      <button
                        type="button"
                        className="up-btn danger"
                        style={{ flex: 1, minWidth: 130 }}
                        disabled={savingAction}
                        onClick={() => handleMarkNoShow(appt)}
                      >
                        ✕ Assente (No-show)
                      </button>
                    </div>
                  )}

                  {isInVisit && (
                    <div
                      style={{
                        padding: 10,
                        borderRadius: 12,
                        background: 'rgba(34, 197, 94, 0.08)',
                        border: '1px solid rgba(34, 197, 94, 0.35)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#86efac' }}>
                        Concludi visita e registra tempo refertazione:
                      </div>

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="up-btn gold"
                          style={{ flex: 1, fontSize: 13 }}
                          disabled={savingAction}
                          onClick={() =>
                            handleCompleteVisit(appt, 'Controllo programmato', true)
                          }
                        >
                          ✓ Concludi + Controllo
                        </button>

                        <button
                          type="button"
                          className="up-btn success"
                          style={{ flex: 1, fontSize: 13 }}
                          disabled={savingAction}
                          onClick={() =>
                            handleCompleteVisit(appt, 'Dimesso / Territorio', false)
                          }
                        >
                          ✓ Concludi (Dimesso)
                        </button>

                        <button
                          type="button"
                          className="up-btn outline"
                          style={{
                            flex: 1,
                            fontSize: 13,
                            borderColor: 'rgba(250, 204, 21, 0.55)',
                            color: '#fde047',
                          }}
                          disabled={savingAction}
                          onClick={() =>
                            handleCompleteVisit(appt, 'Inviato a DMT / Ricovero', false)
                          }
                        >
                          ✓ DMT / Ricovero
                        </button>
                      </div>

                      <button
                        type="button"
                        className="up-link-btn"
                        style={{ alignSelf: 'flex-start', fontSize: 12 }}
                        disabled={savingAction}
                        onClick={() => handleReturnToWaiting(appt)}
                      >
                        ↩ Rimetti in attesa
                      </button>
                    </div>
                  )}

                  {(isCompleted || isNoShow) && (
                    <button
                      type="button"
                      className="up-btn outline full"
                      style={{ borderColor: '#facc15', color: '#fde047', fontSize: 13 }}
                      disabled={savingAction}
                      onClick={() => handleReturnToWaiting(appt)}
                    >
                      ↩ Riapri visita / Rimetti in attesa
                    </button>
                  )}

                  {!isPendingThis ? (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="up-btn outline"
                        style={{
                          flex: 1,
                          fontSize: 13,
                          borderColor: 'rgba(250, 204, 21, 0.5)',
                          color: '#fde047',
                        }}
                        onClick={() =>
                          printPatientReminderA4({
                            patientName: `${appt.patient_last_name} ${appt.patient_first_name}`,
                            patientDob: appt.patient_dob || '',
                            clinicName: activityName,
                            roomName: room.name,
                            appointmentDateISO: appt.appointment_date,
                            appointmentTime: appt.appointment_time,
                            notes: appt.notes || '',
                            patientInstructions: appt.clinics?.patient_instructions || '',
                            bookingContactInfo: appt.clinics?.booking_contact_info || '',
                          })
                        }
                      >
                        🖨️ Promemoria A4
                      </button>
                      <button
                        type="button"
                        className="up-btn outline"
                        style={{
                          flex: 1,
                          fontSize: 13,
                          borderColor: 'rgba(96, 165, 250, 0.65)',
                          color: '#93c5fd',
                        }}
                        onClick={() => setRescheduleAppt(appt)}
                      >
                        ⇄ Sposta data / ora
                      </button>
                      <button
                        type="button"
                        className={`up-btn ${appt.scheduled ? 'primary' : 'outline'}`}
                        style={{ flex: 1, fontSize: 13 }}
                        onClick={() => setPendingAction({ apptId: appt.id, action: 'scheduled' })}
                      >
                        {appt.scheduled ? '✓ Schedulato' : 'Segna Schedulato'}
                      </button>
                      <button
                        type="button"
                        className={`up-btn ${appt.missing_impegnativa ? 'danger' : 'outline'}`}
                        style={{ flex: 1, fontSize: 13 }}
                        onClick={() =>
                          setPendingAction({ apptId: appt.id, action: 'missing_impegnativa' })
                        }
                      >
                        {appt.missing_impegnativa ? '! Impegnativa mancante' : 'Manca impegnativa'}
                      </button>
                    </div>
                  ) : (
                    <div
                      className="up-alert error"
                      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                    >
                      <span>
                        {pendingAction.action === 'scheduled'
                          ? appt.scheduled
                            ? 'Rimuovere lo stato Schedulato?'
                            : 'Confermi di segnare questa visita come Schedulata?'
                          : appt.missing_impegnativa
                          ? 'Segnare l’impegnativa come presente?'
                          : `Confermi? Verrà inviato un alert al medico: "Devi fare impegnativa per ${activityName} per il sig. ${appt.patient_last_name} ${appt.patient_first_name}".`}
                      </span>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="up-btn primary"
                          style={{ flex: 1, fontSize: 13 }}
                          disabled={savingAction}
                          onClick={() => confirmPendingAction(appt)}
                        >
                          {savingAction ? 'Salvataggio...' : 'Conferma'}
                        </button>
                        <button
                          type="button"
                          className="up-btn outline"
                          style={{ fontSize: 13 }}
                          onClick={() => setPendingAction(null)}
                        >
                          Annulla
                        </button>
                      </div>
                    </div>
                  )}

                  {canDeleteAppt && (
                    <button
                      type="button"
                      className="up-link-btn"
                      style={{ color: '#fca5a5', alignSelf: 'flex-end' }}
                      onClick={() => handleDelete(appt.id)}
                    >
                      Elimina visita
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
}
