import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabaseClient';
import {
  formatDateISO,
  formatDateIT,
  generateTimeSlots,
  isGenoaHoliday,
  matchesClinicRecurrence,
  getRoomPreemptingClinic,
} from '../engine/scheduling';
import RescheduleModal from './RescheduleModal';

function getIsoWeekday(isoDate) {
  const d = new Date(isoDate + 'T00:00:00');
  const day = d.getDay();
  return day === 0 ? 7 : day;
}

export default function DayOverview({ mode = 'today', clinics, onOpenClinicAtDate }) {
  const todayISO = formatDateISO(new Date());
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [appointments, setAppointments] = useState([]);
  const [closures, setClosures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rescheduleAppt, setRescheduleAppt] = useState(null);

  const activeDate = mode === 'today' ? todayISO : selectedDate;
  const activeClinics = clinics.filter((c) => c.active);

  useEffect(() => {
    loadDayData();
  }, [activeDate, mode]);

  async function loadDayData() {
    setLoading(true);
    const [{ data: appts }, { data: clos }] = await Promise.all([
      supabase
        .from('appointments')
        .select('*, clinics(id, name, color)')
        .eq('appointment_date', activeDate)
        .order('appointment_time', { ascending: true }),
      supabase
        .from('clinic_closures')
        .select('*')
        .eq('closure_date', activeDate),
    ]);

    setAppointments(appts || []);
    setClosures(clos || []);
    setLoading(false);
  }

  function shiftDay(delta) {
    const d = new Date(selectedDate + 'T00:00:00');
    d.setDate(d.getDate() + delta);
    setSelectedDate(formatDateISO(d));
  }

  const activeDateObj = new Date(activeDate + 'T00:00:00');
  const isHolidayGenoa = isGenoaHoliday(activeDateObj);
  const weekday = getIsoWeekday(activeDate);

  const closureByClinic = {};
  closures.forEach((c) => {
    closureByClinic[c.clinic_id] = c.reason || 'Chiuso';
  });

  const apptsByClinic = {};
  appointments.forEach((a) => {
    if (!apptsByClinic[a.clinic_id]) apptsByClinic[a.clinic_id] = [];
    apptsByClinic[a.clinic_id].push(a);
  });

  return (
    <div>
      {rescheduleAppt && (
        <RescheduleModal
          appointment={rescheduleAppt}
          clinics={activeClinics}
          onClose={() => setRescheduleAppt(null)}
          onRescheduled={() => {
            loadDayData();
          }}
        />
      )}

      {/* INTESTAZIONE */}
      <div className="up-card">
        <div className="patient-header" style={{ marginBottom: mode === 'agenda' ? 12 : 4 }}>
          <div>
            <h3 style={{ margin: 0 }}>
              {mode === 'today' ? `Oggi — ${formatDateIT(todayISO)}` : 'Agenda per Data'}
            </h3>
            <span className="up-muted">
              {appointments.length}{' '}
              {appointments.length === 1 ? 'paziente programmato' : 'pazienti programmati'}
            </span>
          </div>

          {mode === 'agenda' && selectedDate !== todayISO && (
            <button
              type="button"
              className="up-btn outline"
              style={{ padding: '6px 12px', fontSize: 13 }}
              onClick={() => setSelectedDate(todayISO)}
            >
              Torna a Oggi
            </button>
          )}
        </div>

        {/* SELETTORE DATA (SOLO IN MODALITA' AGENDA) */}
        {mode === 'agenda' && (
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
        )}

        {isHolidayGenoa && (
          <div className="up-alert error" style={{ marginTop: 10 }}>
            Festività nazionale o Santo Patrono di Genova (24 giugno): ambulatori chiusi.
          </div>
        )}
      </div>

      {loading && <p className="up-muted" style={{ textAlign: 'center' }}>Caricamento...</p>}

      {/* VISTA "OGGI": ELENCO PAZIENTI DIVISI PER AMBULATORIO */}
      {!loading && mode === 'today' && (
        <div>
          {appointments.length === 0 ? (
            <div className="up-card" style={{ textAlign: 'center' }}>
              <p className="up-muted">Nessun paziente programmato per oggi.</p>
            </div>
          ) : (
            activeClinics.map((clinic) => {
              const list = apptsByClinic[clinic.id] || [];
              if (list.length === 0) return null;

              return (
                <div
                  key={clinic.id}
                  className="up-card"
                  style={{ borderLeft: `5px solid ${clinic.color}` }}
                >
                  <div className="patient-header" style={{ marginBottom: 10 }}>
                    <strong>
                      {clinic.name} ({list.length})
                    </strong>
                    <button
                      type="button"
                      className="up-btn outline"
                      style={{ padding: '5px 10px', fontSize: 12 }}
                      onClick={() => onOpenClinicAtDate(clinic, todayISO)}
                    >
                      Apri stanza
                    </button>
                  </div>

                  {list.map((appt) => (
                    <div
                      key={appt.id}
                      className="patient-header"
                      style={{
                        padding: '8px 0',
                        borderTop: '1px solid #27272a',
                        cursor: 'pointer',
                      }}
                      onClick={() => onOpenClinicAtDate(clinic, todayISO)}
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
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div className="patient-tags">
                          {appt.is_extra_slot && <span className="tag extra">EXTRA</span>}
                          {appt.scheduled && <span className="tag done">Schedulato</span>}
                          {appt.missing_impegnativa && <span className="tag warn">No impegnativa</span>}
                        </div>
                        <button
                          type="button"
                          className="followup-pill-btn"
                          style={{
                            borderColor: 'rgba(96, 165, 250, 0.5)',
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
                      </div>
                    </div>
                  ))}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* VISTA "AGENDA": STATO DEGLI AMBULATORI E PAZIENTI DEL GIORNO SCELTO */}
      {!loading && mode === 'agenda' && (
        <div>
          {activeClinics.map((clinic) => {
            const list = apptsByClinic[clinic.id] || [];
            const isWeekdayMatch = (clinic.open_days || []).includes(weekday);
            const isRecurrenceMatch = !isHolidayGenoa && matchesClinicRecurrence(clinic, activeDateObj);
            const preemptedBy =
              isWeekdayMatch && isRecurrenceMatch
                ? getRoomPreemptingClinic(clinic, activeDateObj, activeClinics)
                : null;
            const isOpenDay = isWeekdayMatch && isRecurrenceMatch && !preemptedBy;
            const closureReason = isHolidayGenoa
              ? 'Festività / Santo Patrono Genova'
              : closureByClinic[clinic.id];
            const totalSlots =
              isOpenDay && !closureReason
                ? generateTimeSlots(clinic.start_time, clinic.end_time, clinic.slot_duration).length
                : 0;
            const freeSlots = Math.max(0, totalSlots - list.length);

            return (
              <div
                key={clinic.id}
                className="patient-row"
                style={{ borderLeft: `5px solid ${clinic.color}` }}
              >
                <div
                  className="patient-header"
                  style={{ cursor: 'pointer' }}
                  onClick={() => onOpenClinicAtDate(clinic, activeDate)}
                >
                  <div>
                    <strong>{clinic.name}</strong>
                    <div className="up-muted" style={{ fontSize: 13 }}>
                      {closureReason
                        ? `Chiuso (${closureReason})`
                        : !isWeekdayMatch
                        ? 'Non attivo in questo giorno'
                        : !isRecurrenceMatch
                        ? 'Non attivo in questa settimana (cadenza programmata)'
                        : preemptedBy
                        ? `Stanza riservata a "${preemptedBy.name}" in questa data`
                        : `${clinic.start_time.slice(0, 5)}–${clinic.end_time.slice(0, 5)} • ${list.length} prenotati / ${freeSlots} liberi`}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div className="patient-tags">
                      {closureReason ? (
                        <span className="tag extra">Chiuso</span>
                      ) : !isOpenDay ? (
                        <span className="tag" style={{ background: '#27272a', color: '#a1a1aa' }}>
                          {preemptedBy ? 'Sospeso' : 'Non previsto'}
                        </span>
                      ) : freeSlots === 0 ? (
                        <span className="tag warn">Pieno ({list.length})</span>
                      ) : (
                        <span className="tag done">{freeSlots} liberi</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="up-btn outline"
                      style={{ padding: '5px 10px', fontSize: 12 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenClinicAtDate(clinic, activeDate);
                      }}
                    >
                      Apri stanza
                    </button>
                  </div>
                </div>

                {/* ELENCO PAZIENTI PRENOTATI IN QUESTA DATA CON PULSANTE SPOSTA */}
                {list.length > 0 && (
                  <div style={{ marginTop: 4 }}>
                    {list.map((appt) => (
                      <div
                        key={appt.id}
                        className="patient-header"
                        style={{
                          padding: '8px 0',
                          borderTop: '1px solid #27272a',
                          cursor: 'pointer',
                        }}
                        onClick={() => onOpenClinicAtDate(clinic, activeDate)}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span className="patient-time">
                            {appt.appointment_time.slice(0, 5)}
                          </span>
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

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div className="patient-tags">
                            {appt.is_extra_slot && <span className="tag extra">EXTRA</span>}
                            {appt.scheduled && <span className="tag done">Schedulato</span>}
                            {appt.missing_impegnativa && (
                              <span className="tag warn">No impegnativa</span>
                            )}
                          </div>

                          <button
                            type="button"
                            className="followup-pill-btn"
                            style={{
                              borderColor: 'rgba(96, 165, 250, 0.5)',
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
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
