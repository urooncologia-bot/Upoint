import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabaseClient';
import {
  formatDateISO,
  formatDateIT,
  getSlotsForSpecificDate,
} from '../engine/scheduling';
import { printPatientReminderA4 } from '../engine/printA4';

export default function RescheduleModal({
  appointment,
  clinics = [],
  onClose,
  onRescheduled,
}) {
  const activeClinics = clinics.filter((c) => c.active);

  const [targetClinicId, setTargetClinicId] = useState(
    appointment?.clinic_id || activeClinics[0]?.id || ''
  );
  const [newDate, setNewDate] = useState(
    appointment?.appointment_date || formatDateISO(new Date())
  );
  const [slotStatus, setSlotStatus] = useState(null);
  const [loadingSlots, setLoadingSlots] = useState(false);

  const [chosenTime, setChosenTime] = useState('');
  const [chosenIsExtra, setChosenIsExtra] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successReceipt, setSuccessReceipt] = useState(null);

  const selectedClinic =
    activeClinics.find((c) => c.id === targetClinicId) ||
    appointment?.clinics ||
    null;

  useEffect(() => {
    if (selectedClinic && newDate) {
      checkTargetDay();
    }
  }, [targetClinicId, newDate]);

  async function checkTargetDay() {
    if (!selectedClinic || !newDate) return;
    setLoadingSlots(true);
    setError('');
    setChosenTime('');
    setChosenIsExtra(false);

    const [{ data: closures }, { data: appts }] = await Promise.all([
      supabase
        .from('clinic_closures')
        .select('*')
        .eq('clinic_id', selectedClinic.id),
      supabase
        .from('appointments')
        .select('id, appointment_date, appointment_time')
        .eq('clinic_id', selectedClinic.id)
        .eq('appointment_date', newDate)
        .neq('id', appointment.id),
    ]);

    const res = getSlotsForSpecificDate({
      clinic: selectedClinic,
      dateISO: newDate,
      closures: closures || [],
      appointments: appts || [],
      allClinics: activeClinics,
    });

    setSlotStatus(res);

    if (res.isOpen && res.freeSlots.length > 0) {
      const currentShort = String(appointment.appointment_time || '').slice(0, 5);
      const preferred = res.freeSlots.includes(currentShort)
        ? currentShort
        : res.freeSlots[0];
      setChosenTime(preferred);
      setChosenIsExtra(false);
    }

    setLoadingSlots(false);
  }

  async function handleConfirmReschedule() {
    if (!selectedClinic || !newDate || !chosenTime) return;
    setSaving(true);
    setError('');

    const timeWithSeconds =
      chosenTime.length === 5 ? `${chosenTime}:00` : chosenTime;

    const { error: updateErr } = await supabase
      .from('appointments')
      .update({
        clinic_id: selectedClinic.id,
        appointment_date: newDate,
        appointment_time: timeWithSeconds,
        is_extra_slot: chosenIsExtra,
        visit_status: 'expected',
        arrival_number: null,
        called_at: null,
      })
      .eq('id', appointment.id);

    setSaving(false);

    if (updateErr) {
      setError(
        updateErr.message || 'Errore durante lo spostamento dell’appuntamento.'
      );
      return;
    }

    setSuccessReceipt({
      patient: `${appointment.patient_last_name} ${appointment.patient_first_name}`,
      patientDob: appointment.patient_dob || '',
      oldDateIT: formatDateIT(appointment.appointment_date),
      oldTime: String(appointment.appointment_time || '').slice(0, 5),
      newClinicName: selectedClinic.name,
      newRoomName: selectedClinic.rooms?.name || '',
      newDateISO: newDate,
      newDateIT: formatDateIT(newDate),
      newTime: chosenTime,
      notes: appointment.notes || '',
      isExtra: chosenIsExtra,
      patientInstructions: selectedClinic.patient_instructions || '',
      bookingContactInfo: selectedClinic.booking_contact_info || '',
    });
  }

  if (!appointment) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'rgba(0, 0, 0, 0.78)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="up-card"
        style={{
          width: '100%',
          maxWidth: 520,
          maxHeight: '90vh',
          overflowY: 'auto',
          margin: 0,
          border: '1px solid rgba(250, 204, 21, 0.45)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.85)',
        }}
      >
        {successReceipt ? (
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                marginBottom: 12,
              }}
            >
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  background: '#16a34a',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: 18,
                  flexShrink: 0,
                }}
              >
                ✓
              </span>
              <div>
                <h3 style={{ margin: 0, color: '#86efac' }}>
                  Appuntamento spostato
                </h3>
                <div className="up-muted" style={{ fontSize: 12 }}>
                  La nuova data e il nuovo orario sono stati salvati.
                </div>
              </div>
            </div>

            <div
              style={{
                padding: 12,
                borderRadius: 12,
                background: '#18181d',
                border: '1px solid #27272a',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                fontSize: 14,
                marginBottom: 14,
              }}
            >
              <div>
                <span className="up-muted">Paziente: </span>
                <strong>{successReceipt.patient}</strong>
              </div>
              <div>
                <span className="up-muted">Data precedente: </span>
                <span style={{ textDecoration: 'line-through', opacity: 0.7 }}>
                  {successReceipt.oldDateIT} alle {successReceipt.oldTime}
                </span>
              </div>
              <div>
                <span className="up-muted">Nuova prestazione: </span>
                <strong>{successReceipt.newClinicName}</strong>
              </div>
              <div>
                <span className="up-muted">Nuova data e ora: </span>
                <strong style={{ color: '#facc15' }}>
                  {successReceipt.newDateIT} alle {successReceipt.newTime}
                </strong>
                {successReceipt.isExtra ? ' (Extra slot)' : ''}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="up-btn gold full"
                onClick={() =>
                  printPatientReminderA4({
                    patientName: successReceipt.patient,
                    patientDob: successReceipt.patientDob,
                    clinicName: successReceipt.newClinicName,
                    roomName: successReceipt.newRoomName,
                    appointmentDateISO: successReceipt.newDateISO,
                    appointmentTime: successReceipt.newTime,
                    notes: successReceipt.notes,
                    patientInstructions: successReceipt.patientInstructions,
                    bookingContactInfo: successReceipt.bookingContactInfo,
                  })
                }
              >
                🖨️ Stampa Promemoria A4 per il Paziente
              </button>

              <button
                type="button"
                className="up-btn primary full"
                onClick={() => {
                  if (onRescheduled) onRescheduled();
                  onClose();
                }}
              >
                ✓ Chiudi e aggiorna vista
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="patient-header" style={{ marginBottom: 12 }}>
              <div>
                <h3 style={{ margin: 0 }}>Sposta Appuntamento</h3>
                <div className="up-muted" style={{ fontSize: 12 }}>
                  <strong>
                    {appointment.patient_last_name} {appointment.patient_first_name}
                  </strong>{' '}
                  • Attuale: {formatDateIT(appointment.appointment_date)} ore{' '}
                  {String(appointment.appointment_time || '').slice(0, 5)}
                </div>
              </div>
              <button
                type="button"
                className="up-btn outline"
                style={{ padding: '6px 12px' }}
                onClick={onClose}
              >
                Annulla
              </button>
            </div>

            <div className="up-form">
              {activeClinics.length > 0 && (
                <label className="up-label">
                  Ambulatorio / Prestazione
                  <select
                    className="up-select"
                    value={targetClinicId}
                    onChange={(e) => setTargetClinicId(e.target.value)}
                  >
                    {activeClinics.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="up-label">
                Nuova data desiderata
                <input
                  type="date"
                  className="up-input"
                  min={formatDateISO(new Date())}
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                />
              </label>

              {loadingSlots && (
                <p className="up-muted" style={{ fontSize: 13 }}>
                  Verifica disponibilità e festività...
                </p>
              )}

              {!loadingSlots && slotStatus && !slotStatus.isOpen && (
                <div className="up-alert error">{slotStatus.reason}</div>
              )}

              {!loadingSlots && slotStatus && slotStatus.isOpen && (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 12,
                    background: '#18181d',
                    border: '1px solid #27272a',
                  }}
                >
                  <div
                    className="up-muted"
                    style={{ fontSize: 12, marginBottom: 8 }}
                  >
                    Orari liberi il <strong>{formatDateIT(newDate)}</strong> (
                    {slotStatus.freeSlots.length} disponibili):
                  </div>

                  {slotStatus.freeSlots.length > 0 ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {slotStatus.freeSlots.map((slot) => {
                        const isSelected = chosenTime === slot && !chosenIsExtra;
                        return (
                          <button
                            key={slot}
                            type="button"
                            className={`day-pill ${isSelected ? 'active' : ''}`}
                            style={{ padding: '6px 11px', fontSize: 12 }}
                            onClick={() => {
                              setChosenTime(slot);
                              setChosenIsExtra(false);
                            }}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="up-alert error">
                      Tutti gli slot ordinari sono occupati in questa data.
                    </div>
                  )}

                  {selectedClinic?.allow_extra_slots && slotStatus.extraTime && (
                    <button
                      type="button"
                      className={`date-option ${chosenIsExtra ? 'selected' : ''}`}
                      style={{
                        borderStyle: 'dashed',
                        marginTop: 10,
                        padding: '8px 12px',
                        fontSize: 13,
                      }}
                      onClick={() => {
                        setChosenTime(slotStatus.extraTime);
                        setChosenIsExtra(true);
                      }}
                    >
                      <span>
                        Forza Extra slot a fine turno ({slotStatus.extraTime})
                      </span>
                      <span className="tag extra">Forzatura</span>
                    </button>
                  )}
                </div>
              )}

              {chosenTime && (
                <div
                  style={{
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: 'rgba(250, 204, 21, 0.08)',
                    border: '1px solid rgba(250, 204, 21, 0.35)',
                    fontSize: 13,
                  }}
                >
                  Nuovo appuntamento:{' '}
                  <strong>
                    {formatDateIT(newDate)} alle {chosenTime}
                  </strong>
                  {chosenIsExtra ? ' (Extra slot)' : ''}
                </div>
              )}

              {error && <div className="up-alert error">{error}</div>}

              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <button
                  type="button"
                  className="up-btn outline"
                  onClick={onClose}
                >
                  Annulla
                </button>
                <button
                  type="button"
                  className="up-btn primary"
                  style={{ flex: 1 }}
                  disabled={!chosenTime || saving}
                  onClick={handleConfirmReschedule}
                >
                  {saving ? 'Spostamento in corso...' : '✓ Conferma Spostamento'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
