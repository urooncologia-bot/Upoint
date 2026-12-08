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
  accessibleDepartments = [],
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

  // Stato Prestazioni (illimitate, con colore attività e condivisione reparti)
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
  const [sharedDeptIds, setSharedDeptIds] = useState([]);
  const [allSharedMap, setAllSharedMap] = useState({});
  const [msg, setMsg] = useState('');
  const [conflictError, setConflictError] = useState('');

  // Stato Chiusure
  const [closures, setClosures] = useState([]);
  const [closureClinicId, setClosureClinicId] = useState('');
  const [closureDate, setClosureDate] = useState('');
  const [closureReason, setClosureReason] = useState('');

  // Stato Utenti, Reparti accessibili (flag) & Extra Slot
  const [users, setUsers] = useState([]);
  const [userExtraDepts, setUserExtraDepts] = useState({});
  const [extraStats, setExtraStats] = useState([]);

  useEffect(() => {
    if (activeDepartmentId) {
      loadRooms();
      loadClinicShares();
    }
  }, [activeDepartmentId, clinics]);

  useEffect(() => {
    if (tab === 'closures') loadClosures();
    if (tab === 'users') loadUsersAndStats();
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

  async function loadClinicShares() {
    const clinicIds = clinics.map((c) => c.id);
    if (clinicIds.length === 0) {
      setAllSharedMap({});
      return;
    }
    const { data } = await supabase
      .from('clinic_departments')
      .select('clinic_id, department_id')
      .in('clinic_id', clinicIds);

    const map = {};
    (data || []).forEach((row) => {
      if (!map[row.clinic_id]) map[row.clinic_id] = [];
      map[row.clinic_id].push(row.department_id);
    });
    setAllSharedMap(map);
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
    setSharedDeptIds([]);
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
    setSharedDeptIds(allSharedMap[c.id] || []);
    setMsg('');
    setConflictError('');
  }

  function toggleDay(dayId) {
    setOpenDays((prev) =>
      prev.includes(dayId) ? prev.filter((d) => d !== dayId) : [...prev, dayId].sort()
    );
  }

  function toggleSharedDept(deptId) {
    setSharedDeptIds((prev) =>
      prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId]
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

    let savedId = editingId;

    if (editingId) {
      await supabase.from('clinics').update(payload).eq('id', editingId);
      setMsg('Prestazione aggiornata.');
    } else {
      const { data } = await supabase.from('clinics').insert(payload).select().single();
      savedId = data?.id;
      setMsg('Nuova prestazione creata.');
    }

    // Aggiorna la condivisione con altri reparti
    if (savedId) {
      await supabase.from('clinic_departments').delete().eq('clinic_id', savedId);
      const cleanShared = sharedDeptIds.filter((id) => id !== activeDepartmentId);
      if (cleanShared.length > 0) {
        await supabase.from('clinic_departments').insert(
          cleanShared.map((deptId) => ({
            clinic_id: savedId,
            department_id: deptId,
          }))
        );
      }
    }

    resetClinicForm();
    onRefreshClinics();
    loadClinicShares();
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
    const [{ data: profilesData }, { data: extraAccessData }, { data: extraData }] = await Promise.all([
      supabase.from('profiles').select('*').order('full_name', { ascending: true }),
      supabase.from('profile_departments').select('profile_id, department_id'),
      isCEO
        ? supabase.from('appointments').select('created_by, appointment_date').eq('is_extra_slot', true)
        : Promise.resolve({ data: [] }),
    ]);

    const profs = profilesData || [];
    setUsers(profs);

    const accessMap = {};
    (extraAccessData || []).forEach((row) => {
      if (!accessMap[row.profile_id]) accessMap[row.profile_id] = [];
      accessMap[row.profile_id].push(row.department_id);
    });
    setUserExtraDepts(accessMap);

    if (isCEO) {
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
  }

  async function updateUser(uid, updates) {
    await supabase.from('profiles').update(updates).eq('id', uid);
    setUsers((prev) => prev.map((u) => (u.id === uid ? { ...u, ...updates } : u)));
  }

  async function toggleUserExtraDept(uid, deptId) {
    const currentList = userExtraDepts[uid] || [];
    const hasAccess = currentList.includes(deptId);

    if (hasAccess) {
      await supabase
        .from('profile_departments')
        .delete()
        .eq('profile_id', uid)
        .eq('department_id', deptId);
      setUserExtraDepts((prev) => ({
        ...prev,
        [uid]: (prev[uid] || []).filter((id) => id !== deptId),
      }));
    } else {
      await supabase.from('profile_departments').insert({
        profile_id: uid,
        department_id: deptId,
      });
      setUserExtraDepts((prev) => ({
        ...prev,
        [uid]: [...(prev[uid] || []), deptId],
      }));
    }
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

  const deptNameMap = {};
  departments.forEach((d) => {
    deptNameMap[d.id] = d.name;
  });

  // Modello blindato: il CEO può flaggare tutti i reparti, il Master solo quelli che gestisce
  const flaggableDepartments = isCEO ? departments : accessibleDepartments;

  const selectedRoomObj = roomMap[roomId] || null;
  const activeDeptName = deptNameMap[activeDepartmentId] || 'Reparto';
  const otherDepartments = departments.filter((d) => d.id !== activeDepartmentId);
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
        <button
          className={`up-btn ${tab === 'users' ? 'primary' : 'outline'}`}
          style={{ flex: 1, minWidth: 95 }}
          onClick={() => setTab('users')}
        >
          {isCEO ? 'Utenti & Extra' : 'Accessi Utenti'}
        </button>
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
                      style={{ padding: '5px 10px', fontSize: 12, color: '#fca5a
