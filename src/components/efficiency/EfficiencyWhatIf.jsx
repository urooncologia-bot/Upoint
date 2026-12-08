import React, { useState, useEffect } from 'react';
import { supabase } from '../../services/supabaseClient';
import { timeToMinutes } from '../../engine/efficiencyEngine';

const DAYS = [
  { id: 1, label: 'Lun' },
  { id: 2, label: 'Mar' },
  { id: 3, label: 'Mer' },
  { id: 4, label: 'Gio' },
  { id: 5, label: 'Ven' },
  { id: 6, label: 'Sab' },
];

export default function EfficiencyWhatIf({
  clinics = [],
  rooms = [],
  devices = [],
  roomDevices = [],
  matrix = [],
  simulatedOverrides = {},
  onChangeOverrides,
  onApplied,
  canEdit = false,
}) {
  // Il simulatore What-If è riservato esclusivamente al Medico Master
  if (!canEdit) return null;

  const activeClinics = clinics
    .filter((c) => c.active)
    .sort((a, b) => (a.grid_position || 999) - (b.grid_position || 999));

  const [isOpen, setIsOpen] = useState(false);
  const [selectedClinicId, setSelectedClinicId] = useState('');
  const [simRoomId, setSimRoomId] = useState('');
  const [simDays, setSimDays] = useState([]);
  const [simStart, setSimStart] = useState('08:00');
  const [simEnd, setSimEnd] = useState('13:00');
  const [applying, setApplying] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (!selectedClinicId && activeClinics.length > 0) {
      loadClinicIntoForm(activeClinics[0].id);
    }
  }, [activeClinics.length]);

  function loadClinicIntoForm(clinicId) {
    setSelectedClinicId(clinicId);
    const base = activeClinics.find((c) => c.id === clinicId);
    if (!base) return;
    const current = simulatedOverrides[clinicId]
      ? { ...base, ...simulatedOverrides[clinicId] }
      : base;

    setSimRoomId(current.room_id || '');
    setSimDays(current.open_days || [1, 2, 3, 4, 5]);
    setSimStart(String(current.start_time || '08:00').slice(0, 5));
    setSimEnd(String(current.end_time || '13:00').slice(0, 5));
  }

  function handleSelectClinic(clinicId) {
    setFeedback('');
    loadClinicIntoForm(clinicId);
  }

  function toggleSimDay(dayId) {
    setSimDays((prev) =>
      prev.includes(dayId) ? prev.filter((d) => d !== dayId) : [...prev, dayId].sort()
    );
  }

  function handleStageSimulation(e) {
    e.preventDefault();
    setFeedback('');
    if (!selectedClinicId) return;

    if (timeToMinutes(simEnd) <= timeToMinutes(simStart)) {
      setFeedback('L’orario di fine deve essere successivo a quello di inizio.');
      return;
    }

    if (simDays.length === 0) {
      setFeedback('Seleziona almeno un giorno di apertura.');
      return;
    }

    const nextOverrides = {
      ...simulatedOverrides,
      [selectedClinicId]: {
        room_id: simRoomId || null,
        open_days: simDays,
        start_time: simStart,
        end_time: simEnd,
      },
    };

    if (onChangeOverrides) onChangeOverrides(nextOverrides);
    setFeedback('Anteprima aggiornata: osserva l’impatto su KPI, Mappa Termica e Alert qui sotto.');
  }

  function handleRemoveSingleOverride(clinicId) {
    const next = { ...simulatedOverrides };
    delete next[clinicId];
    if (onChangeOverrides) onChangeOverrides(next);
    if (clinicId === selectedClinicId) {
      const base = activeClinics.find((c) => c.id === clinicId);
      if (base) {
        setSimRoomId(base.room_id || '');
        setSimDays(base.open_days || []);
        setSimStart(String(base.start_time || '08:00').slice(0, 5));
        setSimEnd(String(base.end_time || '13:00').slice(0, 5));
      }
    }
  }

  function handleResetSimulation() {
    setFeedback('');
    if (onChangeOverrides) onChangeOverrides({});
    if (selectedClinicId) {
      const base = activeClinics.find((c) => c.id === selectedClinicId);
      if (base) {
        setSimRoomId(base.room_id || '');
        setSimDays(base.open_days || []);
        setSimStart(String(base.start_time || '08:00').slice(0, 5));
        setSimEnd(String(base.end_time || '13:00').slice(0, 5));
      }
    }
  }

  // Verifica vincoli tecnici (Indispensabile / Utile) e sovrapposizioni per tutte le modifiche simulate
  const roomDevMap = {};
  roomDevices.forEach((rd) => {
    if (!roomDevMap[rd.room_id]) roomDevMap[rd.room_id] = new Set();
    roomDevMap[rd.room_id].add(rd.device_id);
  });

  const reqMap = {};
  matrix.forEach((m) => {
    reqMap[`${m.clinic_id}_${m.device_id}`] = m.requirement;
  });

  const activeDevices = devices.filter((d) => d.active !== false);
  const effectiveClinics = activeClinics.map((c) =>
    simulatedOverrides[c.id] ? { ...c, ...simulatedOverrides[c.id] } : c
  );

  const blockingIssues = [];
  const warningIssues = [];

  Object.keys(simulatedOverrides).forEach((cid) => {
    const cObj = effectiveClinics.find((c) => c.id === cid);
    if (!cObj) return;

    if (cObj.room_id) {
      const targetRoom = rooms.find((r) => r.id === cObj.room_id);
      const presentDevs = roomDevMap[cObj.room_id] || new Set();

      activeDevices.forEach((dev) => {
        const req = reqMap[`${cObj.id}_${dev.id}`] || 'inutile';
        if (req === 'indispensabile' && !presentDevs.has(dev.id)) {
          blockingIssues.push(
            `Incompatibilità: "${cObj.name}" richiede "${dev.name}" (Indispensabile), assente in ${targetRoom?.name || 'stanza selezionata'}.`
          );
        } else if (req === 'utile' && !presentDevs.has(dev.id)) {
          warningIssues.push(
            `Avviso: "${cObj.name}" ha "${dev.name}" come Utile, ma non è presente in ${targetRoom?.name || 'stanza selezionata'}.`
          );
        }
      });

      // Controllo sovrapposizione oraria nella stessa stanza
      const cStart = timeToMinutes(cObj.start_time);
      const cEnd = timeToMinutes(cObj.end_time);
      effectiveClinics
        .filter((other) => other.id !== cObj.id && other.room_id === cObj.room_id)
        .forEach((other) => {
          const sharedDays = (other.open_days || []).filter((d) =>
            (cObj.open_days || []).includes(d)
          );
          if (sharedDays.length > 0) {
            const oStart = timeToMinutes(other.start_time);
            const oEnd = timeToMinutes(other.end_time);
            if (cStart < oEnd && oStart < cEnd) {
              blockingIssues.push(
                `Sovrapposizione in ${targetRoom?.name || 'stanza'}: "${cObj.name}" collide con "${other.name}".`
              );
            }
          }
        });
    }
  });

  async function handleApplyToDepartment() {
    const entries = Object.entries(simulatedOverrides);
    if (entries.length === 0 || blockingIssues.length > 0) return;

    setApplying(true);
    setFeedback('');

    for (const [clinicId, changes] of entries) {
      await supabase
        .from('clinics')
        .update({
          room_id: changes.room_id,
          open_days: changes.open_days,
          start_time: changes.start_time,
          end_time: changes.end_time,
        })
        .eq('id', clinicId);
    }

    setApplying(false);
    if (onChangeOverrides) onChangeOverrides({});
    setFeedback('✓ Modifiche salvate e applicate definitivamente al reparto.');
    if (onApplied) await onApplied();
  }

  const overrideCount = Object.keys(simulatedOverrides).length;
  const roomNameMap = Object.fromEntries(rooms.map((r) => [r.id, r.name]));

  return (
    <div
      className="up-card"
      style={{
        borderColor: overrideCount > 0 ? 'rgba(250, 204, 21, 0.65)' : '#27272a',
        background: overrideCount > 0 ? 'rgba(250, 204, 21, 0.04)' : undefined,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h3 style={{ margin: 0 }}>Simulatore &ldquo;What-If&rdquo; (Sandbox di Ribilanciamento)</h3>
            {overrideCount > 0 && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: 999,
                  background: 'rgba(250, 204, 21, 0.18)',
                  color: '#facc15',
                }}
              >
                SIMULAZIONE ATTIVA ({overrideCount})
              </span>
            )}
          </div>
          <p className="up-muted" style={{ fontSize: 13, margin: '4px 0 0' }}>
            Testa spostamenti di stanza, giorni o fasce orarie in anteprima senza modificare il calendario reale.
          </p>
        </div>

        <button
          type="button"
          className={`up-btn ${isOpen ? 'outline' : 'primary'}`}
          onClick={() => setIsOpen((v) => !v)}
        >
          {isOpen ? 'Chiudi Sandbox' : 'Attiva Simulatore What-If'}
        </button>
      </div>

      {isOpen && (
        <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid #27272a' }}>
          <form onSubmit={handleStageSimulation} className="up-form">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label className="up-label">
                Prestazione da spostare / testare
                <select
                  className="up-select"
                  value={selectedClinicId}
                  onChange={(e) => handleSelectClinic(e.target.value)}
                >
                  {activeClinics.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="up-label">
                Nuova stanza simulata
                <select
                  className="up-select"
                  value={simRoomId}
                  onChange={(e) => setSimRoomId(e.target.value)}
                >
                  <option value="">— Nessuna stanza fissa —</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12, alignItems: 'end' }}>
              <div>
                <span className="up-label" style={{ marginBottom: 6 }}>
                  Giorni simulati
                </span>
                <div className="day-pills">
                  {DAYS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className={`day-pill ${simDays.includes(d.id) ? 'active' : ''}`}
                      onClick={() => toggleSimDay(d.id)}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="up-label">
                Inizio
                <input
                  type="time"
                  className="up-input"
                  value={simStart}
                  onChange={(e) => setSimStart(e.target.value)}
                />
              </label>

              <label className="up-label">
                Fine
                <input
                  type="time"
                  className="up-input"
                  value={simEnd}
                  onChange={(e) => setSimEnd(e.target.value)}
                />
              </label>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="submit" className="up-btn outline">
                Simula spostamento in anteprima
              </button>
            </div>
          </form>

          {/* Riepilogo modifiche simulate e azioni di conferma/annullamento */}
          {overrideCount > 0 && (
            <div
              style={{
                marginTop: 14,
                padding: 12,
                borderRadius: 12,
                background: '#18181c',
                border: '1px solid #2e2e36',
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8, color: '#facc15' }}>
                Modifiche in anteprima (non ancora salvate sul database):
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
                {Object.entries(simulatedOverrides).map(([cid, ov]) => {
                  const orig = activeClinics.find((c) => c.id === cid);
                  return (
                    <div
                      key={cid}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: '#111115',
                        fontSize: 13,
                      }}
                    >
                      <span>
                        <strong>{orig?.name}</strong> →{' '}
                        {ov.room_id ? roomNameMap[ov.room_id] || 'Stanza' : 'Nessuna stanza'} •{' '}
                        {ov.start_time}–{ov.end_time}
                      </span>
                      <button
                        type="button"
                        className="up-btn outline"
                        style={{ padding: '3px 8px', fontSize: 11 }}
                        onClick={() => handleRemoveSingleOverride(cid)}
                      >
                        Rimuovi
                      </button>
                    </div>
                  );
                })}
              </div>

              {blockingIssues.map((err, idx) => (
                <div key={idx} className="up-alert error" style={{ marginBottom: 8 }}>
                  {err}
                </div>
              ))}

              {warningIssues.map((warn, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'rgba(245, 158, 11, 0.14)',
                    border: '1px solid rgba(245, 158, 11, 0.45)',
                    color: '#fcd34d',
                    fontSize: 13,
                    marginBottom: 8,
                  }}
                >
                  {warn}
                </div>
              ))}

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
                <button
                  type="button"
                  className="up-btn primary"
                  disabled={applying || blockingIssues.length > 0}
                  onClick={handleApplyToDepartment}
                >
                  {applying ? 'Salvataggio...' : 'Applica modifica al reparto'}
                </button>
                <button
                  type="button"
                  className="up-btn danger"
                  onClick={handleResetSimulation}
                >
                  Annulla simulazione
                </button>
              </div>
            </div>
          )}

          {feedback && (
            <div className="up-alert success" style={{ marginTop: 10 }}>
              {feedback}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
