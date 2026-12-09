import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabaseClient';
import { formatDateISO, formatDateIT } from '../engine/scheduling';
import RescheduleModal from './RescheduleModal';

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
      .select('*, clinics(id, name, color)')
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

    await supabase
      .from('appointments')
      .update({
        visit_status: 'in_visit',
        called_at: nowIso,
      })
      .eq('id', appt.id);

    setAppointments((prev) =>
      prev.map((a) =>
        a.id === appt.id ? { ...a, visit_status: 'in_visit', called_at: nowIso } : a
      )
    );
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
      })
      .eq('id', appt.id);

    setAppointments((prev) =>
      prev.map((a) =>
        a.id === appt.id ? { ...a, visit_status: nextStatus, called_at: null } : a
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
      await supabase.from('alerts').insert({
        sender_id: profile.id,
        recipient_id: appt.created_by,
        patient_name: `${appt.patient_last_name} ${appt.patient_first_name}`,
        alert_type: 'Impegnativa mancante',
        message: `Devi fare impegnativa per ${activityName} per il sig. ${appt.patient_last_name} ${appt.patient_first_name} (visita del ${formatDateIT(appt.appointment_date)})`,
      });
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
        <div className="patient-header" style={{ marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>{room.name}</h3>
            <span className="up-muted">
              {appointments.length} {appointments.length === 1 ? 'paziente' : 'pazienti'}
            </span>
          </div>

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
          const activityColor = appt.clinics?.color || '#ea580c';
          const activityName = appt.clinics?.name || 'Prestazione';

          return (
            <div
              key={appt.id}
              className={`patient-row ${isArrived ? 'is-arrived' : ''} ${
                isInVisit ? 'is-in-visit' : ''
              }`}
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
                  {appt.arrival_number ? (
                    <span className={`arrival-number-badge ${isInVisit ? 'green' : ''}`}>
                      N° {appt.arrival_number}
                    </span>
                  ) : null}

                  <span className="patient-time">{appt.appointment_time.slice(0, 5)}</span>

                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong>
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

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <div className="patient-tags">
                    {isInVisit && <span className="tag done">In visita</span>}
                    {isArrived && <span className="tag warn">Arrivato</span>}
                    {appt.is_extra_slot && <span className="tag extra">EXTRA</span>}
                    {appt.missing_impegnativa && <span className="tag warn">No impegnativa</span>}
                  </div>

                  {/* Comando Sposta appuntamento */}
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

                  {/* Comando discreto Controllo: eredita il paziente e manda a tutte le prestazioni */}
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
                  {(appt.patient_dob || appt.patient_phone) && (
                    <div className="up-muted" style={{ fontSize: 13 }}>
                      {appt.patient_dob && <span>Nato il: {formatDateIT(appt.patient_dob)} </span>}
                      {appt.patient_phone && <span>• Tel: {appt.patient_phone}</span>}
                    </div>
                  )}

                  {/* AZIONE PRINCIPALE DI CHIAMATA / RIENTRO IN ATTESA */}
                  {!isInVisit ? (
                    <button
                      type="button"
                      className="up-btn success full"
                      disabled={savingAction}
                      onClick={() => handleCallPatient(appt)}
                    >
                      {appt.arrival_number
                        ? `Chiama in visita (N° ${appt.arrival_number})`
                        : 'Chiama in visita'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="up-btn outline full"
                      style={{ borderColor: '#facc15', color: '#fde047' }}
                      disabled={savingAction}
                      onClick={() => handleReturnToWaiting(appt)}
                    >
                      ↩ Rimetti in attesa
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
