import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabaseClient';
import { formatDateISO, formatDateIT } from '../engine/scheduling';

export default function ClinicDayView({
  clinic,
  onBack,
  onNewBookingInClinic,
  onBookFollowUp,
  onRefreshCounts,
}) {
  const [selectedDate, setSelectedDate] = useState(formatDateISO(new Date()));
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    loadAppointments();
  }, [clinic.id, selectedDate]);

  async function loadAppointments() {
    setLoading(true);
    const { data } = await supabase
      .from('appointments')
      .select('*')
      .eq('clinic_id', clinic.id)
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
  }

  async function toggleField(appt, field) {
    const newValue = !appt[field];
    await supabase
      .from('appointments')
      .update({ [field]: newValue })
      .eq('id', appt.id);

    setAppointments((prev) =>
      prev.map((a) => (a.id === appt.id ? { ...a, [field]: newValue } : a))
    );
  }

  async function handleDelete(apptId) {
    if (!window.confirm('Eliminare questa prenotazione?')) return;
    await supabase.from('appointments').delete().eq('id', apptId);
    setAppointments((prev) => prev.filter((a) => a.id !== apptId));
    if (onRefreshCounts) onRefreshCounts();
  }

  return (
    <div>
      {/* INTESTAZIONE STANZA */}
      <div className="up-card" style={{ borderTop: `5px solid ${clinic.color}` }}>
        <div className="patient-header" style={{ marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>{clinic.name}</h3>
            <span className="up-muted">
              {appointments.length} {appointments.length === 1 ? 'paziente' : 'pazienti'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="up-btn outline" onClick={onBack} style={{ padding: '8px 12px' }}>
              Indietro
            </button>
            <button
              className="up-btn danger"
              onClick={() => onNewBookingInClinic(clinic)}
              style={{ padding: '8px 14px' }}
            >
              + Nuovo
            </button>
          </div>
        </div>

        {/* NAVIGAZIONE GIORNI */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button className="up-btn outline" onClick={() => shiftDay(-1)}>
            &larr;
          </button>
          <input
            type="date"
            className="up-input"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            style={{ textAlign: 'center', fontWeight: 600 }}
          />
          <button className="up-btn outline" onClick={() => shiftDay(1)}>
            &rarr;
          </button>
        </div>
      </div>

      {/* LISTA PAZIENTI */}
      {loading && <p className="up-muted" style={{ textAlign: 'center' }}>Caricamento...</p>}

      {!loading && appointments.length === 0 && (
        <div className="up-card" style={{ textAlign: 'center' }}>
          <p className="up-muted">Nessun paziente prenotato per il {formatDateIT(selectedDate)}.</p>
        </div>
      )}

      {!loading &&
        appointments.map((appt) => {
          const isOpen = expandedId === appt.id;
          return (
            <div key={appt.id} className="patient-row">
              <div
                className="patient-header"
                style={{ cursor: 'pointer' }}
                onClick={() => setExpandedId(isOpen ? null : appt.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="patient-time">{appt.appointment_time.slice(0, 5)}</span>
                  <div>
                    <strong>
                      {appt.patient_last_name} {appt.patient_first_name}
                    </strong>
                    {appt.notes && (
                      <div className="up-muted" style={{ fontSize: 12 }}>
                        {appt.notes}
                      </div>
                    )}
                  </div>
                </div>

                <div className="patient-tags">
                  {appt.is_extra_slot && <span className="tag extra">EXTRA</span>}
                  {appt.scheduled && <span className="tag done">Schedulato</span>}
                  {appt.missing_impegnativa && <span className="tag warn">No impegnativa</span>}
                </div>
              </div>

              {isOpen && (
                <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {(appt.patient_dob || appt.patient_phone) && (
                    <div className="up-muted" style={{ fontSize: 13 }}>
                      {appt.patient_dob && <span>Nato il: {formatDateIT(appt.patient_dob)} </span>}
                      {appt.patient_phone && <span>• Tel: {appt.patient_phone}</span>}
                    </div>
                  )}

                  {/* TASTO RAPIDO CONTROLLO IN 3 TOCCHI */}
                  <button
                    className="up-btn primary full"
                    onClick={() => onBookFollowUp(clinic, appt)}
                  >
                    Prenota controllo successivo
                  </button>

                  {/* SPUNTE INFERMIERE / SEGRETERIA */}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      className={`up-btn ${appt.scheduled ? 'primary' : 'outline'}`}
                      style={{ flex: 1, fontSize: 13 }}
                      onClick={() => toggleField(appt, 'scheduled')}
                    >
                      {appt.scheduled ? '✓ Schedulato' : 'Segna Schedulato'}
                    </button>
                    <button
                      className={`up-btn ${appt.missing_impegnativa ? 'danger' : 'outline'}`}
                      style={{ flex: 1, fontSize: 13 }}
                      onClick={() => toggleField(appt, 'missing_impegnativa')}
                    >
                      {appt.missing_impegnativa ? '! Impegnativa mancante' : 'Impegnativa OK'}
                    </button>
                  </div>

                  <button
                    className="up-link-btn"
                    style={{ color: '#dc2626', alignSelf: 'flex-end' }}
                    onClick={() => handleDelete(appt.id)}
                  >
                    Elimina visita
                  </button>
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
}
