import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabaseClient';
import { formatDateIT } from '../engine/scheduling';

const DAYS = [
  { id: 1, label: 'Lun' },
  { id: 2, label: 'Mar' },
  { id: 3, label: 'Mer' },
  { id: 4, label: 'Gio' },
  { id: 5, label: 'Ven' },
  { id: 6, label: 'Sab' },
  { id: 7, label: 'Dom' },
];

const COLOR_PRESETS = [
  '#2563eb', '#0284c7', '#0891b2', '#0d9488',
  '#16a34a', '#65a30d', '#ca8a04', '#d97706',
  '#ea580c', '#dc2626', '#e11d48', '#db2777',
  '#c026d3', '#9333ea', '#6366f1', '#64748b',
];

const ROLES = ['CEO', 'Medico Master', 'Medico', 'Infermiere Master', 'Infermiere'];
const APP_URL = 'https://upoint-urooncologia.vercel.app/';

function timeToMinutes(t) {
  if (!t) return 0;
  const [h, m] = t.slice(0, 5).split(':').map(Number);
  return h * 60 + m;
}

function formatDays(dayIds = []) {
  return DAYS.filter((d) => dayIds.includes(d.id))
    .map((d) => d.label)
    .join(', ');
}

export default function AdminPanel({
  clinics,
  profile,
  departments = [],
  activeDepartmentId,
  onSelectDepartment,
  onRefreshDepartments,
  onRefreshClinics,
}) {
  const isCEO = profile?.role === 'CEO';
  const [tab, setTab] = useState(isCEO ? 'departments' : 'rooms');
  const [copied, setCopied] = useState(false);

  // Stato Ospedale / Plesso / Reparto (solo CEO)
  const [deptHospital, setDeptHospital] = useState('AOM');
  const [deptSite, setDeptSite] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptMsg, setDeptMsg] = useState('');

  // Stato Stanze (con colore stanza)
  const [rooms, setRooms] = useState([]);
  const [editingRoomId, setEditingRoomId] = useState(null);
  const [roomName, setRoomName] = useState('');
  const [roomDesc, setRoomDesc] = useState('');
  const [roomColor, setRoomColor] = useState(COLOR_PRESETS[0]);
  const [roomMsg, setRoomMsg] = useState('');

  // Stato Prestazioni (illimitate, con colore attività)
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState('');
  const [roomId, setRoomId] = useState('');
  const [color, setColor] = useState(COLOR_PRESETS[4]);
  const [gridPosition, setGridPosition] = useState(1);
  const [openDays, setOpenDays] = useState([1, 2, 3, 4, 5]);
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('13:00');
  const [slotDuration, setSlotDuration] = useState(15);
  const [allowExtra, setAllowExtra] = useState(true);
  const [active, setActive] = useState(true);
  const [msg, setMsg] = useState('');
  const [conflictError, setConflictError] = useState('');

  // Stato Chiusure
  const [closures, setClosures] = useState([]);
  const [closureClinicId, setClosureClinicId] = useState('');
  const [closureDate, setClosureDate] = useState('');
  const [closureReason, setClosureReason] = useState('');

  // Stato Utenti & Extra Slot (solo CEO)
  const [users, setUsers] = useState([]);
  const [extraStats, setExtraStats] = useState([]);

  useEffect(() => {
    if (activeDepartmentId) {
      loadRooms();
    }
  }, [activeDepartmentId]);

  useEffect(() => {
    if (tab === 'closures') loadClosures();
    if (tab === 'users' && isCEO) loadUsersAndStats();
  }, [tab, activeDepartmentId]);

  async function createDepartment(e) {
    e.preventDefault();
    setDeptMsg('');
    const cleanHosp = deptHospital.trim();
    const cleanSite = deptSite.trim();
    const cleanName = deptName.trim();
    if (!cleanHosp || !cleanSite || !cleanName) return;

    const fullName = `${cleanName} — ${cleanSite} (${cleanHosp})`;
    const { data, error } = await supabase
      .from('departments')
      .insert({
        name: fullName,
        hospital: cleanHosp,
        site: cleanSite,
        description: `${cleanHosp} • Plesso ${cleanSite}`,
        active: true,
      })
      .select()
      .single();

    if (error) {
      setDeptMsg('Esiste già un reparto con questi dati.');
      return;
    }

    setDeptName('');
    setDeptSite('');
    setDeptMsg(`Reparto "${fullName}" creato.`);
    if (onRefreshDepartments) await onRefreshDepartments();
    if (data && onSelectDepartment) onSelectDepartment(data.id);
  }

  async function loadRooms() {
    if (!activeDepartmentId) return;
    const { data } = await supabase
      .from('rooms')
      .select('*')
      .eq('department_id', activeDepartmentId)
      .order('name', { ascending: true });
    setRooms(data || []);
  }

  async function saveRoom(e) {
    e.preventDefault();
    setRoomMsg('');
    const payload = {
      name: roomName.trim(),
      description: roomDesc.trim() || null,
      color: roomColor,
      department_id: activeDepartmentId,
      active: true,
    };

    if (editingRoomId) {
      await supabase.from('rooms').update(payload).eq('id', editingRoomId);
      setRoomMsg('Stanza aggiornata.');
    } else {
      await supabase.from('rooms').insert(payload);
      setRoomMsg('Nuova stanza creata.');
    }

    setEditingRoomId(null);
    setRoomName('');
    setRoomDesc('');
    setRoomColor(COLOR_PRESETS[(rooms.length + 1) % COLOR_PRESETS.length]);
    loadRooms();
    onRefreshClinics();
  }

  function startEditRoom(r) {
    setEditingRoomId(r.id);
    setRoomName(r.name);
    setRoomDesc(r.description || '');
    setRoomColor(r.color || COLOR_PRESETS[0]);
    setRoomMsg('');
  }

  async function deleteRoom(id) {
    if (!window.confirm('Eliminare questa stanza? Le prestazioni associate resteranno salvate senza stanza assegnata.')) {
      return;
    }
    await supabase.from('rooms').delete().eq('id', id);
    loadRooms();
    onRefreshClinics();
  }

  function resetClinicForm() {
    setEditingId(null);
    setName('');
    setRoomId('');
    setColor(COLOR_PRESETS[clinics.length % COLOR_PRESETS.length]);
    setGridPosition(clinics.length + 1);
    setOpenDays([1, 2, 3, 4, 5]);
    setStartTime('08:00');
    setEndTime('13:00');
    setSlotDuration(15);
    setAllowExtra(true);
    setActive(true);
    setConflictError('');
  }

  function startEditClinic(c) {
    setEditingId(c.id);
    setName(c.name);
    setRoomId(c.room_id || '');
    setColor(c.color || COLOR_PRESETS[0]);
    setGridPosition(c.grid_position || 1);
    setOpenDays(c.open_days || [1, 2, 3, 4, 5]);
    setStartTime(c.start_time.slice(0, 5));
    setEndTime(c.end_time.slice(0, 5));
    setSlotDuration(c.slot_duration);
    setAllowExtra(c.allow_extra_slots);
    setActive(c.active);
    setMsg('');
    setConflictError('');
  }

  function toggleDay(dayId) {
    setOpenDays((prev) =>
      prev.includes(dayId) ? prev.filter((d) => d !== dayId) : [...prev, dayId].sort()
    );
  }

  function findRoomConflict() {
    if (!roomId || !active) return null;

    const newStart = timeToMinutes(startTime);
    const newEnd = timeToMinutes(endTime);
    if (newEnd <= newStart) {
      return 'L’orario di fine deve essere successivo a quello di inizio.';
    }

    const sameRoomClinics = clinics.filter(
      (c) => c.room_id === roomId && c.active && c.id !== editingId
    );

    for (const other of sameRoomClinics) {
      const sharedDays = (other.open_days || []).filter((d) => openDays.includes(d));
      if (sharedDays.length === 0) continue;

      const otherStart = timeToMinutes(other.start_time);
      const otherEnd = timeToMinutes(other.end_time);
      const overlaps = newStart < otherEnd && otherStart < newEnd;

      if (overlaps) {
        const roomNameObj = rooms.find((r) => r.id === roomId)?.name || 'questa stanza';
        return `Sovrapposizione in ${roomNameObj}: "${other.name}" occupa già ${formatDays(sharedDays)} dalle ${other.start_time.slice(0, 5)} alle ${other.end_time.slice(0, 5)}.`;
      }
    }

    return null;
  }

  async function saveClinic(e) {
    e.preventDefault();
    setMsg('');
    setConflictError('');

    const conflict = findRoomConflict();
    if (conflict) {
      setConflictError(conflict);
      return;
    }

    const payload = {
      name: name.trim(),
      department_id: activeDepartmentId,
      room_id: roomId || null,
      color,
      grid_position: Math.max(1, Number(gridPosition) || 1),
      open_days: openDays,
      start_time: startTime,
      end_time: endTime,
      slot_duration: Number(slotDuration),
      allow_extra_slots: allowExtra,
      active,
    };

    if (editingId) {
      await supabase.from('clinics').update(payload).eq('id', editingId);
      setMsg('Prestazione aggiornata.');
    } else {
      await supabase.from('clinics').insert(payload);
      setMsg('Nuova prestazione creata.');
    }
    resetClinicForm();
    onRefreshClinics();
  }

  async function loadClosures() {
    const clinicIds = clinics.map((c) => c.id);
    if (clinicIds.length === 0) {
      setClosures([]);
      return;
    }
    const { data } = await supabase
      .from('clinic_closures')
      .select('*, clinics(name)')
      .in('clinic_id', clinicIds)
      .order('closure_date', { ascending: true });
    setClosures(data || []);
    if (!closureClinicId && clinics.length > 0) {
      setClosureClinicId(clinics[0].id);
    }
  }

  async function addClosure(e) {
    e.preventDefault();
    if (!closureClinicId || !closureDate) return;
    await supabase.from('clinic_closures').insert({
      clinic_id: closureClinicId,
      closure_date: closureDate,
      reason: closureReason.trim() || 'Chiuso',
      created_by: profile.id,
    });
    setClosureDate('');
    setClosureReason('');
    loadClosures();
  }

  async function removeClosure(id) {
    await supabase.from('clinic_closures').delete().eq('id', id);
    loadClosures();
  }

  async function loadUsersAndStats() {
    const [{ data: profilesData }, { data: extraData }] = await Promise.all([
      supabase.from('profiles').select('*').order('full_name', { ascending: true }),
      supabase.from('appointments').select('created_by, appointment_date').eq('is_extra_slot', true),
    ]);

    const profs = profilesData || [];
    setUsers(profs);

    const counts = {};
    (extraData || []).forEach((row) => {
      if (!row.created_by) return;
      counts[row.created_by] = (counts[row.created_by] || 0) + 1;
    });

    const stats = Object.entries(counts)
      .map(([uid, count]) => {
        const u = profs.find((p) => p.id === uid);
        return { name: u?.full_name || u?.username || 'Utente', count };
      })
      .sort((a, b) => b.count - a.count);

    setExtraStats(stats);
  }

  async function updateUser(uid, updates) {
    await supabase.from('profiles').update(updates).eq('id', uid);
    setUsers((prev) => prev.map((u) => (u.id === uid ? { ...u, ...updates } : u)));
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(APP_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  const roomMap = {};
  rooms.forEach((r) => {
    roomMap[r.id] = r;
  });

  const selectedRoomObj = roomMap[roomId] || null;
  const activeDeptName = departments.find((d) => d.id === activeDepartmentId)?.name || 'Reparto';
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=16&data=${encodeURIComponent(APP_URL)}`;

  return (
    <div>
      {/* MENU SEZIONI */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        {isCEO && (
          <button
            className={`up-btn ${tab === 'departments' ? 'primary' : 'outline'}`}
            style={{ flex: 1, minWidth: 95 }}
            onClick={() => setTab('departments')}
          >
            Reparti
          </button>
        )}
        <button
          className={`up-btn ${tab === 'rooms' ? 'primary' : 'outline'}`}
          style={{ flex: 1, minWidth: 95 }}
          onClick={() => setTab('rooms')}
        >
          Stanze
        </button>
        <button
          className={`up-btn ${tab === 'clinics' ? 'primary' : 'outline'}`}
          style={{ flex: 1, minWidth: 95 }}
          onClick={() => setTab('clinics')}
        >
          Prestazioni
        </button>
        <button
          className={`up-btn ${tab === 'closures' ? 'primary' : 'outline'}`}
          style={{ flex: 1, minWidth: 95 }}
          onClick={() => setTab('closures')}
        >
          Chiusure
        </button>
        {isCEO && (
          <button
            className={`up-btn ${tab === 'users' ? 'primary' : 'outline'}`}
            style={{ flex: 1, minWidth: 95 }}
            onClick={() => setTab('users')}
          >
            Utenti & Extra
          </button>
        )}
        <button
          className={`up-btn ${tab === 'qr' ? 'primary' : 'outline'}`}
          style={{ flex: 1, minWidth: 95 }}
          onClick={() => setTab('qr')}
        >
          QR Code
        </button>
      </div>

      {/* TAB 0: OSPEDALI, PLESSI & REPARTI (SOLO CEO) */}
      {tab === 'departments' && isCEO && (
        <div>
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>Nuovo Ospedale / Plesso / Reparto</h3>
            <p className="up-muted" style={{ marginBottom: 14 }}>
              Crea una nuova cartella reparto indipendente specificando Azienda/Ospedale, Plesso e Reparto.
            </p>
            <form onSubmit={createDepartment} className="up-form">
              <label className="up-label">
                Ospedale / Azienda
                <input
                  className="up-input"
                  placeholder="es. AOM, San Martino, Galliera"
                  value={deptHospital}
                  onChange={(e) => setDeptHospital(e.target.value)}
                  required
                />
              </label>
              <label className="up-label">
                Plesso / Presidio
                <input
                  className="up-input"
                  placeholder="es. Villa Scassi, Micone, Gallino"
                  value={deptSite}
                  onChange={(e) => setDeptSite(e.target.value)}
                  required
                />
              </label>
              <label className="up-label">
                Reparto
                <input
                  className="up-input"
                  placeholder="es. Urologia, Oncologia, Cardiologia"
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  required
                />
              </label>
              {deptMsg && <div className="up-alert success">{deptMsg}</div>}
              <button type="submit" className="up-btn primary full">
                Crea Reparto
              </button>
            </form>
          </div>

          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>Reparti attivi ({departments.length})</h3>
            {departments.map((d) => {
              const isCurrent = d.id === activeDepartmentId;
              return (
                <div
                  key={d.id}
                  className="patient-header"
                  style={{
                    padding: '10px 0',
                    borderTop: '1px solid #27272a',
                  }}
                >
                  <div>
                    <strong>{d.name}</strong>
                    {isCurrent && (
                      <span className="tag done" style={{ marginLeft: 8 }}>Attivo</span>
                    )}
                    {d.hospital && (
                      <div className="up-muted" style={{ fontSize: 12 }}>
                        {d.hospital} {d.site ? `• ${d.site}` : ''}
                      </div>
                    )}
                  </div>
                  {!isCurrent && (
                    <button
                      className="up-btn outline"
                      style={{ padding: '6px 12px', fontSize: 12 }}
                      onClick={() => onSelectDepartment && onSelectDepartment(d.id)}
                    >
                      Apri reparto
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 1: STANZE FISICHE (PRIMO COLORE) */}
      {tab === 'rooms' && (
        <div>
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>
              {editingRoomId ? 'Modifica Stanza' : `Nuova Stanza — ${activeDeptName}`}
            </h3>
            <p className="up-muted" style={{ marginBottom: 14 }}>
              Il colore della stanza sarà il <strong>primo colore</strong> visibile sui pulsanti delle prestazioni che si svolgono qui dentro.
            </p>
            <form onSubmit={saveRoom} className="up-form">
              <label className="up-label">
                Nome Stanza
                <input
                  className="up-input"
                  placeholder="es. Stanza 1 - Endoscopia"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  required
                />
              </label>

              <div>
                <span className="up-label" style={{ marginBottom: 6 }}>Colore Stanza (1° colore)</span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setRoomColor(c)}
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: '50%',
                        background: c,
                        border: roomColor === c ? '3px solid #facc15' : '2px solid #27272a',
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                </div>
              </div>

              <label className="up-label">
                Note / Piano (opzionale)
                <input
                  className="up-input"
                  placeholder="es. Piano 2, lato ambulatori"
                  value={roomDesc}
                  onChange={(e) => setRoomDesc(e.target.value)}
                />
              </label>

              {roomMsg && <div className="up-alert success">{roomMsg}</div>}
              <div style={{ display: 'flex', gap: 10 }}>
                {editingRoomId && (
                  <button
                    type="button"
                    className="up-btn outline"
                    onClick={() => {
                      setEditingRoomId(null);
                      setRoomName('');
                      setRoomDesc('');
                    }}
                  >
                    Annulla
                  </button>
                )}
                <button type="submit" className="up-btn primary" style={{ flex: 1 }}>
                  {editingRoomId ? 'Salva Stanza' : 'Crea Stanza'}
                </button>
              </div>
            </form>
          </div>

          {rooms.length === 0 && (
            <div className="up-card" style={{ textAlign: 'center' }}>
              <p className="up-muted">Nessuna stanza creata in {activeDeptName}.</p>
            </div>
          )}

          {rooms.map((r) => {
            const assigned = clinics.filter((c) => c.room_id === r.id);
            return (
              <div key={r.id} className="up-card" style={{ borderLeft: `4px solid ${r.color || '#3b82f6'}` }}>
                <div className="patient-header" style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: '50%',
                        background: r.color || '#3b82f6',
                        display: 'inline-block',
                      }}
                    />
                    <div>
                      <strong>{r.name}</strong>
                      {r.description && (
                        <div className="up-muted" style={{ fontSize: 12 }}>{r.description}</div>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="up-btn outline"
                      style={{ padding: '5px 10px', fontSize: 12 }}
                      onClick={() => startEditRoom(r)}
                    >
                      Modifica
                    </button>
                    <button
                      className="up-btn outline"
                      style={{ padding: '5px 10px', fontSize: 12, color: '#fca5a5' }}
                      onClick={() => deleteRoom(r.id)}
                    >
                      Elimina
                    </button>
                  </div>
                </div>

                {assigned.length === 0 ? (
                  <p className="up-muted" style={{ fontSize: 13 }}>
                    Nessuna prestazione assegnata a questa stanza.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                    {assigned.map((c) => (
                      <div
                        key={c.id}
                        className="patient-header"
                        style={{
                          padding: '6px 10px',
                          background: '#1e1e22',
                          borderRadius: 10,
                          borderLeft: `4px solid ${c.color}`,
                        }}
                      >
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{c.name}</span>
                        <span className="up-muted" style={{ fontSize: 12 }}>
                          {formatDays(c.open_days)} • {c.start_time.slice(0, 5)}–{c.end_time.slice(0, 5)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: PRESTAZIONI ILLIMITATE (SECONDO COLORE) */}
      {tab === 'clinics' && (
        <div>
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>
              {editingId ? 'Modifica Prestazione' : `Nuova Prestazione — ${activeDeptName}`}
            </h3>
            <form onSubmit={saveClinic} className="up-form">
              <label className="up-label">
                Nome Prestazione (visibile ai medici)
                <input
                  className="up-input"
                  placeholder="es. Cistoscopia, Uro-Oncologia"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>

              <label className="up-label">
                Stanza fisica assegnata (1° colore)
                <select
                  className="up-select"
                  value={roomId}
                  onChange={(e) => {
                    setRoomId(e.target.value);
                    setConflictError('');
                  }}
                >
                  <option value="">— Nessuna stanza (colore singolo) —</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>

              <div>
                <span className="up-label" style={{ marginBottom: 6 }}>Colore Attività (2° colore)</span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: '50%',
                        background: c,
                        border: color === c ? '3px solid #facc15' : '2px solid #27272a',
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                </div>
              </div>

              {/* Anteprima doppio colore */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: '#18181d', borderRadius: 12, border: '1px solid #27272a' }}>
                <span
                  style={{
                    width: 44,
                    height: 8,
                    borderRadius: 999,
                    background: selectedRoomObj
                      ? `linear-gradient(90deg, ${selectedRoomObj.color || '#3b82f6'} 50%, ${color} 50%)`
                      : color,
                  }}
                />
                <span className="up-muted" style={{ fontSize: 12 }}>
                  {selectedRoomObj
                    ? `Anteprima doppio colore: ${selectedRoomObj.name} + Attività`
                    : 'Anteprima colore singolo (assegna una stanza per il doppio colore)'}
                </span>
              </div>

              <div>
                <span className="up-label" style={{ marginBottom: 6 }}>Giorni di apertura</span>
                <div className="day-pills">
                  {DAYS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className={`day-pill ${openDays.includes(d.id) ? 'active' : ''}`}
                      onClick={() => toggleDay(d.id)}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label className="up-label">
                  Inizio
                  <input type="time" className="up-input" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
                </label>
                <label className="up-label">
                  Fine
                  <input type="time" className="up-input" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label className="up-label">
                  Durata slot
                  <select className="up-select" value={slotDuration} onChange={(e) => setSlotDuration(e.target.value)}>
                    <option value={15}>15 min</option>
                    <option value={20}>20 min</option>
                    <option value={30}>30 min</option>
                    <option value={45}>45 min</option>
                    <option value={60}>60 min</option>
                  </select>
                </label>
                <label className="up-label">
                  Ordine griglia (illimitato: 1, 2, 3...)
                  <input
                    type="number"
                    min="1"
                    className="up-input"
                    value={gridPosition}
                    onChange={(e) => setGridPosition(e.target.value)}
                    required
                  />
                </label>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                <input type="checkbox" checked={allowExtra} onChange={(e) => setAllowExtra(e.target.checked)} />
                Consenti Extra Slot in caso di saturazione
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                Prestazione attiva e visibile nella Home
              </label>

              {conflictError && <div className="up-alert error">{conflictError}</div>}
              {msg && <div className="up-alert success">{msg}</div>}

              <div style={{ display: 'flex', gap: 10 }}>
                {editingId && (
                  <button type="button" className="up-btn outline" onClick={resetClinicForm}>
                    Annulla
                  </button>
                )}
                <button type="submit" className="up-btn primary" style={{ flex: 1 }}>
                  {editingId ? 'Salva modifiche' : 'Crea Prestazione'}
                </button>
              </div>
            </form>
          </div>

          {clinics.map((c) => {
            const rObj = roomMap[c.room_id];
            return (
              <div key={c.id} className="patient-row">
                <div className="patient-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span
                      style={{
                        width: 22,
                        height: 14,
                        borderRadius: 4,
                        background: rObj
                          ? `linear-gradient(90deg, ${rObj.color || '#3b82f6'} 50%, ${c.color} 50%)`
                          : c.color,
                        display: 'inline-block',
                      }}
                    />
                    <div>
                      <strong>{c.name}</strong>{' '}
                      {rObj && (
                        <span className="tag" style={{ background: 'rgba(250, 204, 21, 0.14)', color: '#facc15', marginLeft: 4 }}>
                          {rObj.name}
                        </span>
                      )}
                      {!c.active && <span className="tag warn" style={{ marginLeft: 4 }}>Disattiva</span>}
                      <div className="up-muted" style={{ fontSize: 12 }}>
                        {formatDays(c.open_days)} • {c.start_time.slice(0, 5)}–{c.end_time.slice(0, 5)} • {c.slot_duration} min • Ordine {c.grid_position}
                      </div>
                    </div>
                  </div>
                  <button className="up-btn outline" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => startEditClinic(c)}>
                    Modifica
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: CHIUSURE E FERIE */}
      {tab === 'closures' && (
        <div>
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>Chiudi una prestazione</h3>
            <form onSubmit={addClosure} className="up-form">
              <label className="up-label">
                Prestazione
                <select className="up-select" value={closureClinicId} onChange={(e) => setClosureClinicId(e.target.value)}>
                  {clinics.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>
              <label className="up-label">
                Data di chiusura
                <input type="date" className="up-input" value={closureDate} onChange={(e) => setClosureDate(e.target.value)} required />
              </label>
              <label className="up-label">
                Motivo (opzionale)
                <input className="up-input" placeholder="es. Congresso, Ferie" value={closureReason} onChange={(e) => setClosureReason(e.target.value)} />
              </label>
              <button type="submit" className="up-btn danger full">Chiudi in questa data</button>
            </form>
          </div>

          {closures.map((cl) => (
            <div key={cl.id} className="patient-row">
              <div className="patient-header">
                <div>
                  <strong>{cl.clinics?.name}</strong> — {formatDateIT(cl.closure_date)}
                  <div className="up-muted" style={{ fontSize: 12 }}>{cl.reason}</div>
                </div>
                <button className="up-btn outline" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => removeClosure(cl.id)}>
                  Rimuovi
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 4: UTENTI (PRIMA REPARTO, POI RUOLO) & EXTRA SLOT */}
      {tab === 'users' && isCEO && (
        <div>
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>Monitoraggio Extra Slot</h3>
            {extraStats.length === 0 ? (
              <p className="up-muted">Nessuna forzatura / extra slot registrata finora.</p>
            ) : (
              extraStats.map((s) => (
                <div key={s.name} className="patient-header" style={{ padding: '6px 0', borderBottom: '1px solid #27272a' }}>
                  <span>{s.name}</span>
                  <span className="tag extra">{s.count} extra</span>
                </div>
              ))
            )}
          </div>

          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>Gestione Utenti ({users.length})</h3>
            {users.map((u) => (
              <div key={u.id} style={{ padding: '12px 0', borderBottom: '1px solid #27272a', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="patient-header">
                  <div>
                    <strong>{u.full_name || u.username}</strong>
                    <div className="up-muted" style={{ fontSize: 12 }}>{u.username} • {u.email}</div>
                  </div>
                  <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={!!u.active}
                      onChange={(e) => updateUser(u.id, { active: e.target.checked })}
                    />
                    Attivo
                  </label>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label className="up-label">
                    1. Reparto / Plesso
                    <select
                      className="up-select"
                      value={u.department_id || ''}
                      onChange={(e) => updateUser(u.id, { department_id: e.target.value || null })}
                    >
                      <option value="">— Seleziona reparto —</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </label>

                  <label className="up-label">
                    2. Ruolo
                    <select
                      className="up-select"
                      value={u.role || 'Medico'}
                      onChange={(e) => updateUser(u.id, { role: e.target.value })}
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: QR CODE UFFICIALE PER I COLLEGHI */}
      {tab === 'qr' && (
        <div className="up-card" style={{ textAlign: 'center' }}>
          <h3 style={{ marginTop: 0 }}>Installa Upoint sui telefoni del reparto</h3>
          <p className="up-muted" style={{ marginBottom: 18 }}>
            Fai inquadrare questo QR Code ai colleghi con la fotocamera del telefono.
          </p>

          <div
            style={{
              background: '#ffffff',
              padding: 16,
              borderRadius: 18,
              display: 'inline-block',
              marginBottom: 16,
            }}
          >
            <img
              src={qrSrc}
              alt="QR Code Upoint"
              style={{ width: 240, height: 240, display: 'block' }}
            />
          </div>

          <div className="up-muted" style={{ fontSize: 13, marginBottom: 14, wordBreak: 'break-all' }}>
            {APP_URL}
          </div>

          <button className="up-btn primary full" onClick={handleCopyLink} style={{ marginBottom: 18 }}>
            {copied ? '✓ Link copiato!' : 'Copia link app'}
          </button>

          <div style={{ textAlign: 'left', borderTop: '1px solid #27272a', paddingTop: 14, fontSize: 13, color: '#9ca3af', lineHeight: 1.5 }}>
            <div><strong style={{ color: '#f8fafc' }}>iPhone (Safari):</strong> tocca Condividi → Aggiungi alla schermata Home.</div>
            <div style={{ marginTop: 6 }}><strong style={{ color: '#f8fafc' }}>Android (Chrome):</strong> tocca i tre puntini in alto a destra → Installa app.</div>
          </div>
        </div>
      )}
    </div>
  );
}
