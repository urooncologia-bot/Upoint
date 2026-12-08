import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../services/supabaseClient';
import { timeToMinutes } from '../../engine/efficiencyEngine';

const DAYS = [
  { id: 1, label: 'Lun' },
  { id: 2, label: 'Mar' },
  { id: 3, label: 'Mer' },
  { id: 4, label: 'Gio' },
  { id: 5, label: 'Ven' },
  { id: 6, label: 'Sab' },
  { id: 7, label: 'Dom' },
];

const fmtDays = (ids = []) =>
  DAYS.filter((d) => ids.includes(d.id)).map((d) => d.label).join(', ');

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
  const activeClinics = useMemo(
    () =>
      clinics
        .filter((c) => c.active)
        .sort((a, b) => (a.grid_position || 999) - (b.grid_position || 999)),
    [clinics]
  );

  const [isOpen, setIsOpen] = useState(false);
  const [selectedClinicId, setSelectedClinicId] = useState('');
  const [simRoomId, setSimRoomId] = useState('');
  const [simDays, setSimDays] = useState([]);
  const [simStart, setSimStart] = useState('08:00');
  const [simEnd, setSimEnd] = useState('13:00');
  const [dbRoomOccupants, setDbRoomOccupants] = useState([]);
  const [applying, setApplying] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    if (!selectedClinicId && activeClinics.length > 0) {
      loadClinicIntoForm(activeClinics[0].id);
    }
  }, [activeClinics]);

  useEffect(() => {
    if (!simRoomId) {
      setDbRoomOccupants([]);
      return;
    }
    supabase
      .from('clinics')
      .select('id, name, open_days, start_time, end_time, active, room_id')
      .eq('room_id', simRoomId)
      .eq('active', true)
      .then(({ data }) => setDbRoomOccupants(data || []));
  }, [simRoomId, clinics]);

  // Mappa dotazione stanze e matrice presidi
  const roomDevMap = useMemo(() => {
    const map = {};
    roomDevices.forEach((rd) => {
      if (!map[rd.room_id]) map[rd.room_id] = new Set();
      map[rd.room_id].add(rd.device_id);
    });
    return map;
  }, [roomDevices]);

  const reqMap = useMemo(() => {
    const map = {};
    matrix.forEach((m) => {
      map[`${m.clinic_id}_${m.device_id}`] = m.requirement;
    });
    return map;
  }, [matrix]);

  const activeDevices = useMemo(
    () => devices.filter((d) => d.active !== false),
    [devices]
  );

  // Occupanti effettivi della stanza selezionata (combinando DB + eventuali altre simulazioni attive)
  const effectiveOccupantsInTargetRoom = useMemo(() => {
    if (!simRoomId) return [];

    const byId = new Map();
    dbRoomOccupants.forEach((c) => {
      if (c.id !== selectedClinicId) {
        const ov = simulatedOverrides[c.id];
        const finalRoomId = ov ? ov.room_id : c.room_id;
        if (finalRoomId === simRoomId) {
          byId.set(c.id, ov ? { ...c, ...ov } : c);
        }
      }
    });

    activeClinics.forEach((c) => {
      if (c.id === selectedClinicId) return;
      const ov = simulatedOverrides[c.id];
      const finalRoom = ov ? { ...c, ...ov } : c;
      if (finalRoom.room_id === simRoomId) {
        byId.set(c.id, finalRoom);
      } else {
        byId.delete(c.id);
      }
    });

    return Array.from(byId.values());
  }, [simRoomId, dbRoomOccupants, activeClinics, simulatedOverrides, selectedClinicId]);

  // Controllo live anti-sovrapposizione e compatibilità presidi nel form
  const liveFormConflict = useMemo(() => {
    if (timeToMinutes(simEnd) <= timeToMinutes(simStart)) {
      return 'L’orario di fine deve essere successivo a quello di inizio.';
    }
    if (simDays.length === 0) {
      return 'Seleziona almeno un giorno di apertura.';
    }
    if (!simRoomId) return null;

    const s = timeToMinutes(simStart);
    const e = timeToMinutes(simEnd);

    for (const o of effectiveOccupantsInTargetRoom) {
      const shared = (o.open_days || []).filter((d) => simDays.includes(d));
      if (shared.length > 0 && s < timeToMinutes(o.end_time) && timeToMinutes(o.start_time) < e) {
        return `Sovrapposizione rilevata: "${o.name}" occupa già questa stanza il ${fmtDays(shared)} dalle ${String(o.start_time).slice(0, 5)} alle ${String(o.end_time).slice(0, 5)}.`;
      }
    }
    return null;
  }, [simRoomId, simDays, simStart, simEnd, effectiveOccupantsInTargetRoom]);

  const liveDeviceAlert = useMemo(() => {
    if (!simRoomId || !selectedClinicId) return null;
    const presentDevs = roomDevMap[simRoomId] || new Set();
    const missingIndisp = activeDevices.filter(
      (dev) => reqMap[`${selectedClinicId}_${dev.id}`] === 'indispensabile' && !presentDevs.has(dev.id)
    );
    if (missingIndisp.length > 0) {
      return `Attenzione: nella stanza selezionata manca il presidio INDISPENSABILE "${missingIndisp.map((d) => d.name).join(', ')}".`;
    }
    return null;
  }, [simRoomId, selectedClinicId, roomDevMap, activeDevices, reqMap]);

  // Verifica globale su tutte le modifiche simulate prima del salvataggio su DB
  const { blockingIssues, warningIssues } = useMemo(() => {
    const blocking = [];
    const warnings = [];
    const effectiveClinics = activeClinics.map((c) =>
      simulatedOverrides[c.id] ? { ...c, ...simulatedOverrides[c.id] } : c
    );

    Object.keys(simulatedOverrides).forEach((cid) => {
      const cObj = effectiveClinics.find((c) => c.id === cid);
      if (!cObj || !cObj.room_id) return;

      const targetRoom = rooms.find((r) => r.id === cObj.room_id);
      const presentDevs = roomDevMap[cObj.room_id] || new Set();

      activeDevices.forEach((dev) => {
        const req = reqMap[`${cObj.id}_${dev.id}`] || 'inutile';
        if (req === 'indispensabile' && !presentDevs.has(dev.id)) {
          blocking.push(
            `Incompatibilità: "${cObj.name}" richiede "${dev.name}" (Indispensabile), assente in ${targetRoom?.name || 'stanza selezionata'}.`
          );
        } else if (req === 'utile' && !presentDevs.has(dev.id)) {
          warnings.push(
            `Avviso: "${cObj.name}" ha "${dev.name}" come Utile, ma non è presente in ${targetRoom?.name || 'stanza selezionata'}.`
          );
        }
      });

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
              blocking.push(
                `Sovrapposizione in ${targetRoom?.name || 'stanza'}: "${cObj.name}" collide con "${other.name}".`
              );
            }
          }
        });
    });

    return { blockingIssues: blocking, warningIssues: warnings };
  }, [simulatedOverrides, activeClinics, rooms, roomDevMap, activeDevices, reqMap]);

  // Il simulatore What-If è riservato esclusivamente al Medico Master
  if (!canEdit) return null;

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
    setFeedback({ type: '', text: '' });
    loadClinicIntoForm(clinicId);
  }

  function toggleSimDay(dayId) {
    setSimDays((prev) =>
      prev.includes(dayId) ? prev.filter((d) => d !== dayId) : [...prev, dayId].sort()
    );
  }

  function handleStageSimulation(e) {
    e.preventDefault();
    setFeedback({ type: '', text: '' });
    if (!selectedClinicId || liveFormConflict) return;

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
    setFeedback({
      type: 'success',
      text: 'Anteprima aggiornata: osserva l’impatto su KPI, Mappa Termica e Alert qui sotto.',
    });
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
    setFeedback({ type: '', text: '' });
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

  async function handleApplyToDepartment() {
    const entries = Object.entries(simulatedOverrides);
    if (entries.length === 0 || blockingIssues.length > 0) return;

    setApplying(true);
    setFeedback({ type: '', text: '' });

    for (const [clinicId, changes] of entries) {
      const { error } = await supabase
        .from('clinics')
        .update({
          room_id: changes.room_id,
          open_days: changes.open_days,
          start_time: changes.start_time,
          end_time: changes.end_time,
        })
        .eq('id', clinicId);

      if (error) {
        setApplying(false);
        setFeedback({
          type: 'error',
          text: error.message || 'Errore durante l’applicazione delle modifiche.',
        });
        return;
      }
    }

    setApplying(false);
    if (onChangeOverrides) onChangeOverrides({});
    setFeedback({
      type: 'success',
      text: '✓ Modifiche salvate e applicate definitivamente al reparto.',
    });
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

            {/* Stato occupazione live della stanza selezionata */}
            {simRoomId && (
              <div
                style={{
                  padding: '8px 12px',
                  background: '#18181d',
                  borderRadius: 10,
                  border: '1px solid #27272a',
                  fontSize: 12,
                }}
              >
                <div style={{ fontWeight: 700, color: '#e4e4e7', marginBottom: 4 }}>
                  Occupazione di {roomNameMap[simRoomId] || 'questa stanza'}:
                </div>
                {effectiveOccupantsInTargetRoom.length === 0 ? (
                  <span className="up-muted">
                    Stanza completamente libera in tutti i giorni e orari.
                  </span>
                ) : (
                  effectiveOccupantsInTargetRoom.map((o) => (
                    <div key={o.id} className="up-muted">
                      • <strong>{o.name}</strong>: {fmtDays(o.open_days)} (
                      {String(o.start_time).slice(0, 5)}–{String(o.end_time).slice(0, 5)})
                    </div>
                  ))
                )}
              </div>
            )}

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

            {liveFormConflict && <div className="up-alert error">{liveFormConflict}</div>}
            {!liveFormConflict && liveDeviceAlert && (
              <div className="up-alert error">{liveDeviceAlert}</div>
            )}

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="submit"
                className="up-btn outline"
                disabled={!!liveFormConflict}
              >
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
                        {fmtDays(ov.open_days)} ({ov.start_time}–{ov.end_time})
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

          {feedback.text && (
            <div
              className={`up-alert ${feedback.type === 'error' ? 'error' : 'success'}`}
              style={{ marginTop: 10 }}
            >
              {feedback.text}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
