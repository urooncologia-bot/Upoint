import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabaseClient';
import { PRIORITIES, findAvailableDates, formatDateIT } from '../engine/scheduling';

export default function BookingFlow({
  clinics,
  profile,
  initialClinic = null,
  initialPatient = null,
  onDone,
  onCancel,
}) {
  const activeClinics = clinics.filter((c) => c.active);

  // Se è un controllo di un paziente già aperto, salta direttamente alle priorità (step 3)
  const startStep = initialPatient ? 3 : initialClinic ? 2 : 1;

  const [step, setStep] = useState(startStep);
  const [selectedClinic, setSelectedClinic] = useState(initialClinic);
  const [firstName, setFirstName] = useState(initialPatient?.patient_first_name || '');
  const [lastName, setLastName] = useState(initialPatient?.patient_last_name || '');
  const [dob, setDob] = useState(initialPatient?.patient_dob || '');
  const [phone, setPhone] = useState(initialPatient?.patient_phone || '');
  const [notes, setNotes] = useState('');

  const [priorityCode, setPriorityCode] = useState('');
  const [availability, setAvailability] = useState(null);
  const [loadingDates, setLoadingDates] = useState(false);

  const [chosenDate, setChosenDate] = useState(null); // { date, time, isExtra }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (step === 4 && selectedClinic && priorityCode) {
      loadAvailability();
    }
  }, [step, selectedClinic, priorityCode]);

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
    });

    setAvailability(res);
    setLoadingDates(false);
  }

  async function handleConfirm() {
    if (!chosenDate || !selectedClinic) return;
    setSaving(true);
    setError('');

    const { error: insertErr } = await supabase.from('appointments').insert({
      clinic_id: selectedClinic.id,
      appointment_date: chosenDate.date,
      appointment_time: chosenDate.time,
      patient_first_name: firstName.trim(),
      patient_last_name: lastName.trim(),
      patient_dob: dob || null,
      patient_phone: phone.trim() || null,
      priority_code: priorityCode,
      is_extra_slot: chosenDate.isExtra,
      notes: notes.trim() || null,
      created_by: profile.id,
    });

    setSaving(false);
    if (insertErr) {
      setError('Errore nel salvataggio della prenotazione. Riprova.');
      return;
    }
    onDone();
  }

  return (
    <div className="up-card">
      <div className="patient-header" style={{ marginBottom: 14 }}>
        <h3 style={{ margin: 0 }}>
          {initialPatient ? `Controllo: ${firstName} ${lastName}` : 'Nuova Prenotazione'}
        </h3>
        <button className="up-btn outline" onClick={onCancel} style={{ padding: '6px 12px' }}>
          Annulla
        </button>
      </div>

      {/* STEP 1: SCELTA AMBULATORIO */}
      {step === 1 && (
        <div>
          <p className="up-muted" style={{ marginBottom: 12 }}>1. Scegli l&apos;ambulatorio</p>
          <div className="priority-grid">
            {activeClinics.map((c) => (
              <button
                key={c.id}
                className="priority-btn"
                style={{ backgroundColor: c.color, color: '#ffffff' }}
                onClick={() => {
                  setSelectedClinic(c);
                  setStep(initialPatient ? 3 : 2);
                }}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* STEP 2: DATI PAZIENTE */}
      {step === 2 && (
        <form
          className="up-form"
          onSubmit={(e) => {
            e.preventDefault();
            setStep(3);
          }}
        >
          <p className="up-muted">
            Ambulatorio: <strong>{selectedClinic?.name}</strong>
          </p>
          <label className="up-label">
            Nome *
            <input
              className="up-input"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
            />
          </label>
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

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="up-btn outline" onClick={() => setStep(1)}>
              Indietro
            </button>
            <button type="submit" className="up-btn primary" style={{ flex: 1 }}>
              Avanti
            </button>
          </div>
        </form>
      )}

      {/* STEP 3: CODICE COLORE PRIORITA' */}
      {step === 3 && (
        <div>
          <div className="patient-header" style={{ marginBottom: 12 }}>
            <span className="up-muted">
              Stanza: <strong>{selectedClinic?.name}</strong>
            </span>
            <button className="up-link-btn" onClick={() => setStep(1)}>
              Cambia stanza
            </button>
          </div>
          <p className="up-muted" style={{ marginBottom: 12 }}>Scegli la tempistica:</p>

          <div className="priority-grid">
            {PRIORITIES.map((p) => (
              <button
                key={p.code}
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
            <button className="up-btn outline full" style={{ marginTop: 14 }} onClick={() => setStep(2)}>
              Indietro ai dati paziente
            </button>
          )}
        </div>
      )}

      {/* STEP 4: SCELTA DATA E CONFERMA */}
      {step === 4 && (
        <div>
          <p className="up-muted" style={{ marginBottom: 12 }}>
            {selectedClinic?.name} • <strong>{firstName} {lastName}</strong>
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
                      className={`date-option ${isSel ? 'selected' : ''}`}
                      onClick={() =>
                        setChosenDate({ date: item.date, time: item.firstSlot, isExtra: false })
                      }
                    >
                      <span>{formatDateIT(item.date)} — ore {item.firstSlot}</span>
                      <span className="up-muted">{item.totalFree} liberi</span>
                    </button>
                  );
                })
              ) : (
                <div className="up-alert error">
                  Finestra completa: nessun posto libero nell&apos;intervallo richiesto.
                </div>
              )}

              {/* PRIMA DATA UTILE SE LA FINESTRA E' PIENA */}
              {availability.inWindow.length === 0 && availability.firstAvailableAfter && (
                <button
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

              {/* EXTRA SLOT DISCRETO (SE ABILITATO) */}
              {availability.inWindow.length === 0 &&
                selectedClinic.allow_extra_slots &&
                availability.firstOpenDateInWindow && (
                  <button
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

          {error && <div className="up-alert error" style={{ marginTop: 12 }}>{error}</div>}

          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button className="up-btn outline" onClick={() => setStep(3)}>
              Indietro
            </button>
            <button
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
