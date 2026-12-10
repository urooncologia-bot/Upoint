import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabaseClient';
import {
  PRIORITIES,
  findAvailableDates,
  formatDateISO,
  formatDateIT,
} from '../engine/scheduling';
import { printPatientReminderA4 } from '../engine/printA4';

export default function BookingFlow({
  clinics,
  profile,
  initialClinic = null,
  initialPatient = null,
  isWalkIn = false,
  onDone,
  onCancel,
}) {
  const isCupOrAdmin = ['CEO', 'Admin', 'Infermiere Master'].includes(profile?.role);
  const allDeptActiveClinics = clinics.filter((c) => c.active);

  // Le prestazioni marcate "Solo importazione CUP / Accettazione" non compaiono
  // nella griglia delle procedure selezionabili dai medici durante la visita
  const selectableClinics = allDeptActiveClinics.filter(
    (c) => !c.cup_only_import || isCupOrAdmin
  );

  // Se è un controllo di un paziente già aperto, parte sempre dallo Step 1 (tutte le prestazioni)
  // e dopo la scelta salta direttamente allo Step 3 (tempistica) saltando i dati anagrafici
  const startStep = initialClinic && !initialPatient ? 2 : 1;

  const [step, setStep] = useState(startStep);
  const [selectedClinic, setSelectedClinic] = useState(initialClinic);
  const [firstName, setFirstName] = useState(initialPatient?.patient_first_name || '');
  const [lastName, setLastName] = useState(initialPatient?.patient_last_name || '');
  const [dob, setDob] = useState(initialPatient?.patient_dob || '');
  const [phone, setPhone] = useState(initialPatient?.patient_phone || '');
  const [notes, setNotes] = useState('');
  const [walkInNumber, setWalkInNumber] = useState('');

  const [priorityCode, setPriorityCode] = useState('');
  const [availability, setAvailability] = useState(null);
  const [loadingDates, setLoadingDates] = useState(false);

  const [chosenDate, setChosenDate] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedReceipt, setSavedReceipt] = useState(null);

  useEffect(() => {
    if (step === 4 && selectedClinic && priorityCode && !isWalkIn) {
      loadAvailability();
    }
  }, [step, selectedClinic, priorityCode, isWalkIn]);

  async function loadAvailability() {
    setLoadingDates(true);
    setError('');
    setChosenDate(null);

    const [{ data: closures }, { data: appointments }] = await Promise.all([
      supabase.from('clinic_closures').select('*').eq('clinic_id', selectedClinic.id),
      supabase
        .from('appointments')
        .select('appointment_date, appointment_time')
        .eq('clinic_id', selectedClinic.id),
    ]);

    const res = findAvailableDates({
      clinic: selectedClinic,
      priorityCode,
      closures: closures || [],
      appointments: appointments || [],
      allClinics: allDeptActiveClinics,
    });

    setAvailability(res);
    setLoadingDates(false);
  }

  async function handleWalkInSubmit(e) {
    e.preventDefault();
    if (!selectedClinic) return;
    setSaving(true);
    setError('');

    const now = new Date();
    const todayISO = formatDateISO(now);
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}:00`;
    const parsedNum = parseInt(walkInNumber, 10);

    const { error: insertErr } = await supabase.from('appointments').insert({
      clinic_id: selectedClinic.id,
      appointment_date: todayISO,
      appointment_time: timeStr,
      patient_first_name: firstName.trim(),
      patient_last_name: lastName.trim(),
      patient_dob: dob || null,
      patient_phone: phone.trim() || null,
      priority_code: 'B',
      is_extra_slot: true,
      scheduled: true,
      arrival_number: !Number.isNaN(parsedNum) && parsedNum > 0 ? parsedNum : null,
      visit_status: !Number.isNaN(parsedNum) && parsedNum > 0 ? 'arrived' : 'expected',
      notes: notes.trim() || 'Inserimento estemporaneo',
      created_by: profile.id,
    });

    setSaving(false);
    if (insertErr) {
      setError('Errore nel salvataggio del paziente estemporaneo.');
      return;
    }
    onDone();
  }

  async function handleConfirm() {
    if (!chosenDate || !selectedClinic) return;
    setSaving(true);
    setError('');

    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const cleanNotes = notes.trim() || null;

    const { error: insertErr } = await supabase.from('appointments').insert({
      clinic_id: selectedClinic.id,
      appointment_date: chosenDate.date,
      appointment_time: chosenDate.time,
      patient_first_name: cleanFirst,
      patient_last_name: cleanLast,
      patient_dob: dob || null,
      patient_phone: phone.trim() || null,
      priority_code: priorityCode,
      is_extra_slot: chosenDate.isExtra,
      notes: cleanNotes,
      created_by: profile.id,
    });

    setSaving(false);
    if (insertErr) {
      setError('Errore nel salvataggio della prenotazione. Riprova.');
      return;
    }

    setSavedReceipt({
      patientName: `${cleanLast} ${cleanFirst}`,
      patientDob: dob || '',
      clinicName: selectedClinic.name,
      roomName: selectedClinic.rooms?.name || '',
      appointmentDateISO: chosenDate.date,
      appointmentTime: chosenDate.time,
      isExtra: chosenDate.isExtra,
      notes: cleanNotes || '',
      patientInstructions: selectedClinic.patient_instructions || '',
      bookingContactInfo: selectedClinic.booking_contact_info || '',
    });
  }

  if (savedReceipt) {
    return (
      <div
        className="up-card"
        style={{
          border: '1px solid rgba(34, 197, 94, 0.55)',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <span
            style={{
              width: 34,
              height: 34,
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
            <h3 style={{ margin: 0, color: '#86efac' }}>Prenotazione Confermata</h3>
            <div className="up-muted" style={{ fontSize: 12 }}>
              Appuntamento salvato in agenda e inviato alla coda CUP.
            </div>
          </div>
        </div>

        <div
          style={{
            padding: 14,
            borderRadius: 12,
            background: '#18181e',
            border: '1px solid #27272a',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontSize: 14,
            marginBottom: 16,
          }}
        >
          <div>
            <span className="up-muted">Paziente: </span>
            <strong>{savedReceipt.patientName}</strong>
          </div>
          <div>
            <span className="up-muted">Prestazione: </span>
            <strong>{savedReceipt.clinicName}</strong>
            {savedReceipt.roomName ? ` (${savedReceipt.roomName})` : ''}
          </div>
          <div>
            <span className="up-muted">Data e ora: </span>
            <strong style={{ color: '#facc15' }}>
              {formatDateIT(savedReceipt.appointmentDateISO)} alle{' '}
              {String(savedReceipt.appointmentTime).slice(0, 5)}
            </strong>
            {savedReceipt.isExtra ? ' (Extra slot)' : ''}
          </div>
          {savedReceipt.notes && (
            <div>
              <span className="up-muted">Note: </span>
              <span>{savedReceipt.notes}</span>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            className="up-btn gold full"
            onClick={() =>
              printPatientReminderA4({
                patientName: savedReceipt.patientName,
                patientDob: savedReceipt.patientDob,
                clinicName: savedReceipt.clinicName,
                roomName: savedReceipt.roomName,
                appointmentDateISO: savedReceipt.appointmentDateISO,
                appointmentTime: savedReceipt.appointmentTime,
                notes: savedReceipt.notes,
                patientInstructions: savedReceipt.patientInstructions,
                bookingContactInfo: savedReceipt.bookingContactInfo,
              })
            }
          >
            🖨️ Stampa Promemoria A4 per il Paziente
          </button>

          <button type="button" className="up-btn primary full" onClick={onDone}>
            ✓ Chiudi e torna alle Stanze
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="up-card">
      <div className="patient-header" style={{ marginBottom: 14 }}>
        <h3 style={{ margin: 0 }}>
          {isWalkIn
            ? 'Inserimento Paziente Estemporaneo'
            : initialPatient
            ? `Controllo: ${lastName} ${firstName}`
            : 'Nuova Prenotazione'}
        </h3>
        <button
          type="button"
          className="up-btn outline"
          onClick={onCancel}
          style={{ padding: '6px 12px' }}
        >
          Annulla
        </button>
      </div>

      {/* STEP 1: SCELTA PRESTAZIONE */}
      {step === 1 && (
        <div>
          <p className="up-muted" style={{ marginBottom: 12 }}>
            {initialPatient
              ? 'Scegli la prestazione per il prossimo appuntamento (dati paziente già caricati):'
              : '1. Scegli la prestazione'}
          </p>
          <div className="priority-grid">
            {selectableClinics.map((c) => (
              <button
                key={c.id}
                type="button"
                className="priority-btn"
                style={{ backgroundColor: c.color, color: '#ffffff' }}
                onClick={() => {
                  setSelectedClinic(c);
                  setStep(initialPatient ? 3 : 2);
                }}
              >
                <div>{c.name}</div>
                {c.rooms?.name && (
                  <div style={{ fontSize: 11, opacity: 0.85, marginTop: 3 }}>
                    {c.rooms.name}
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* STEP 2: DATI PAZIENTE (oppure salvataggio diretto se Estemporaneo) */}
      {step === 2 && (
        <form
          className="up-form"
          onSubmit={(e) => {
            if (isWalkIn) {
              handleWalkInSubmit(e);
            } else {
              e.preventDefault();
              setStep(3);
            }
          }}
        >
          <p className="up-muted">
            Prestazione: <strong>{selectedClinic?.name}</strong>
          </p>
          <label className="up-label">
            Cognome *
            <input
              className="up-input"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              required
            />
          </label>
          <label className="up-label">
            Nome *
            <input
              className="up-input"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
            />
          </label>
          {isWalkIn && (
            <label className="up-label">
              Numero di turno assegnato (opzionale)
              <input
                type="number"
                min="1"
                className="up-input"
                placeholder="es. 15"
                value={walkInNumber}
                onChange={(e) => setWalkInNumber(e.target.value)}
              />
            </label>
          )}
          <label className="up-label">
            Data di nascita (opzionale)
            <input
              type="date"
              className="up-input"
              value={dob}
              onChange={(e) => setDob(e.target.value)}
            />
          </label>
          <label className="up-label">
            Telefono (opzionale)
            <input
              type="tel"
              className="up-input"
              placeholder="es. 333 1234567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <label className="up-label">
            Note brevi (opzionale)
            <input
              className="up-input"
              placeholder="es. portare TC, PSA..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          {error && <div className="up-alert error">{error}</div>}

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="up-btn outline" onClick={() => setStep(1)}>
              Indietro
            </button>
            <button type="submit" className="up-btn primary" style={{ flex: 1 }} disabled={saving}>
              {isWalkIn
                ? saving
                  ? 'Inserimento...'
                  : 'Inserisci in Stanza Oggi'
                : 'Avanti'}
            </button>
          </div>
        </form>
      )}

      {/* STEP 3: CODICE COLORE PRIORITA' */}
      {step === 3 && (
        <div>
          <div className="patient-header" style={{ marginBottom: 12 }}>
            <span className="up-muted">
              Prestazione: <strong>{selectedClinic?.name}</strong>
            </span>
            <button type="button" className="up-link-btn" onClick={() => setStep(1)}>
              Cambia prestazione
            </button>
          </div>
          <p className="up-muted" style={{ marginBottom: 12 }}>
            Scegli la tempistica:
          </p>

          <div className="priority-grid">
            {PRIORITIES.map((p) => (
              <button
                key={p.code}
                type="button"
                className="priority-btn"
                style={{
                  backgroundColor: p.color,
                  color: p.textColor,
                  border: p.border ? '2px solid #cbd5e1' : 'none',
                }}
                onClick={() => {
                  setPriorityCode(p.code);
                  setStep(4);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>

          {!initialPatient && (
            <button
              type="button"
              className="up-btn outline full"
              style={{ marginTop: 14 }}
              onClick={() => setStep(2)}
            >
              Indietro ai dati paziente
            </button>
          )}
        </div>
      )}

      {/* STEP 4: SCELTA DATA E CONFERMA */}
      {step === 4 && (
        <div>
          <p className="up-muted" style={{ marginBottom: 12 }}>
            {selectedClinic?.name} •{' '}
            <strong>
              {lastName} {firstName}
            </strong>
          </p>

          {loadingDates && <p className="up-muted">Ricerca date disponibili...</p>}

          {!loadingDates && availability && (
            <div className="date-list">
              {availability.inWindow.length > 0 ? (
                availability.inWindow.map((item) => {
                  const isSel = chosenDate?.date === item.date && !chosenDate.isExtra;
                  return (
                    <button
                      key={item.date}
                      type="button"
                      className={`date-option ${isSel ? 'selected' : ''}`}
                      onClick={() =>
                        setChosenDate({ date: item.date, time: item.firstSlot, isExtra: false })
                      }
                    >
                      <span>
                        {formatDateIT(item.date)} — ore {item.firstSlot}
                      </span>
                      <span className="up-muted">{item.totalFree} liberi</span>
                    </button>
                  );
                })
              ) : (
                <div className="up-alert error">
                  Finestra completa: nessun posto libero nell&apos;intervallo richiesto.
                </div>
              )}

              {availability.inWindow.length === 0 && availability.firstAvailableAfter && (
                <button
                  type="button"
                  className={`date-option ${
                    chosenDate?.date === availability.firstAvailableAfter.date && !chosenDate.isExtra
                      ? 'selected'
                      : ''
                  }`}
                  onClick={() =>
                    setChosenDate({
                      date: availability.firstAvailableAfter.date,
                      time: availability.firstAvailableAfter.firstSlot,
                      isExtra: false,
                    })
                  }
                >
                  <span>
                    Prima data utile: {formatDateIT(availability.firstAvailableAfter.date)} (ore{' '}
                    {availability.firstAvailableAfter.firstSlot})
                  </span>
                  <span className="tag done">Consigliata</span>
                </button>
              )}

              {availability.inWindow.length === 0 &&
                selectedClinic.allow_extra_slots &&
                availability.firstOpenDateInWindow && (
                  <button
                    type="button"
                    className={`date-option ${chosenDate?.isExtra ? 'selected' : ''}`}
                    style={{ borderStyle: 'dashed' }}
                    onClick={() =>
                      setChosenDate({
                        date: availability.firstOpenDateInWindow.date,
                        time: availability.firstOpenDateInWindow.extraTime,
                        isExtra: true,
                      })
                    }
                  >
                    <span>
                      Extra slot: {formatDateIT(availability.firstOpenDateInWindow.date)} (a fine turno)
                    </span>
                    <span className="tag extra">Forzatura</span>
                  </button>
                )}
            </div>
          )}

          {error && (
            <div className="up-alert error" style={{ marginTop: 12 }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button type="button" className="up-btn outline" onClick={() => setStep(3)}>
              Indietro
            </button>
            <button
              type="button"
              className="up-btn primary"
              style={{ flex: 1 }}
              disabled={!chosenDate || saving}
              onClick={handleConfirm}
            >
              {saving ? 'Salvataggio...' : 'Conferma Prenotazione'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
