import React, { useState, useEffect, useMemo } from 'react';
import { createClient } from '@supabase/supabase-js';
import { supabase } from '../services/supabaseClient';
import { formatDateIT } from '../engine/scheduling';

const DAYS = [
  { id: 1, label: 'Lun' }, { id: 2, label: 'Mar' }, { id: 3, label: 'Mer' },
  { id: 4, label: 'Gio' }, { id: 5, label: 'Ven' }, { id: 6, label: 'Sab' }, { id: 7, label: 'Dom' },
];

const COLORS = [
  '#1d4ed8', '#2563eb', '#3b82f6', '#0284c7', '#06b6d4', '#0891b2',
  '#0d9488', '#14b8a6', '#059669', '#16a34a', '#22c55e', '#65a30d',
  '#84cc16', '#eab308', '#ca8a04', '#d97706', '#f59e0b', '#ea580c',
  '#f97316', '#dc2626', '#ef4444', '#e11d48', '#f43f5e', '#db2777',
  '#ec4899', '#c026d3', '#d946ef', '#9333ea', '#a855f7', '#7c3aed',
  '#6366f1', '#4f46e5', '#475569', '#64748b', '#78716c', '#a16207',
];

const ALL_ROLES = ['CEO', 'Medico Master', 'Medico', 'Infermiere Master', 'Infermiere'];
const DOCTOR_ROLES = ['Medico', 'Medico Master'];
const NURSE_ROLES = ['Infermiere', 'Infermiere Master'];
const APP_URL = 'https://upoint-urooncologia.vercel.app/';

const toMin = (t) => {
  if (!t) return 0;
  const [h, m] = String(t).slice(0, 5).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

const fmtDays = (ids = []) =>
  DAYS.filter((d) => ids.includes(d.id)).map((d) => d.label).join(', ');

function ColorPickerField({ label, value, onChange }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <span className="up-label" style={{ margin: 0 }}>{label}</span>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#a1a1aa', cursor: 'pointer' }}>
          <span>Sfumatura libera:</span>
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            style={{ width: 28, height: 22, border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }}
          />
        </label>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            style={{
              width: 24,
              height: 24,
              borderRadius: '50%',
              background: c,
              border: value?.toLowerCase() === c.toLowerCase() ? '3px solid #facc15' : '1px solid #27272a',
              cursor: 'pointer',
              padding: 0,
            }}
          />
        ))}
      </div>
    </div>
  );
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
  const isPrimario = Boolean(profile?.can_efficiency) && !isCEO;
  const isMedicoMaster = profile?.role === 'Medico Master';
  const isInfermiereMaster = profile?.role === 'Infermiere Master';
  const isCoordinator =
    Boolean(profile?.is_coordinator) && NURSE_ROLES.includes(profile?.role);

  // Chi può gestire Stanze, Ambulatori e Chiusure
  const canManageStructure = isCEO || isPrimario || isMedicoMaster;

  // Ruoli che questo utente può creare
  const creatableRoles = useMemo(() => {
    if (isCEO) return ['Medico', 'Medico Master', 'Infermiere', 'Infermiere Master', 'CEO'];
    if (isPrimario) return ['Medico', 'Medico Master', 'Infermiere', 'Infermiere Master'];
    if (isCoordinator) return ['Infermiere', 'Infermiere Master'];
    if (isMedicoMaster) return ['Medico', 'Infermiere'];
    if (isInfermiereMaster) return ['Infermiere'];
    return [];
  }, [isCEO, isPrimario, isCoordinator, isMedicoMaster, isInfermiereMaster]);

  const defaultTab = isCEO
    ? 'departments'
    : canManageStructure
    ? 'rooms'
    : 'users';

  const [tab, setTab] = useState(defaultTab);
  const [copied, setCopied] = useState(false);

  // Reparti (solo CEO)
  const [deptHospital, setDeptHospital] = useState('AOM');
  const [deptSite, setDeptSite] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptMsg, setDeptMsg] = useState('');

  // Stanze
  const [rooms, setRooms] = useState([]);
  const [editRoomId, setEditRoomId] = useState(null);
  const [roomName, setRoomName] = useState('');
  const [roomDesc, setRoomDesc] = useState('');
  const [roomColor, setRoomColor] = useState(COLORS[1]);
  const [roomMsg, setRoomMsg] = useState('');

  // Prestazioni / Ambulatori
  const [editId, setEditId] = useState(null);
  const [name, setName] = useState('');
  const [roomId, setRoomId] = useState('');
  const [roomOccupants, setRoomOccupants] = useState([]);
  const [color, setColor] = useState(COLORS[17]);
  const [gridPos, setGridPos] = useState(1);
  const [openDays, setOpenDays] = useState([1, 2, 3, 4, 5]);
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('13:00');
  const [slotDur, setSlotDur] = useState(15);
  const [allowExtra, setAllowExtra] = useState(true);
  const [active, setActive] = useState(true);
  const [sharedDeptIds, setSharedDeptIds] = useState([]);
  const [allSharedMap, setAllSharedMap] = useState({});
  const [msg, setMsg] = useState('');
  const [saveErr, setSaveErr] = useState('');

  // Chiusure & Utenti
  const [closures, setClosures] = useState([]);
  const [closureClinicId, setClosureClinicId] = useState('');
  const [closureDate, setClosureDate] = useState('');
  const [closureReason, setClosureReason] = useState('');
  const [users, setUsers] = useState([]);
  const [userExtraDepts, setUserExtraDepts] = useState({});
  const [extraStats, setExtraStats] = useState([]);

  // Creazione nuovo utente
  const [newFullName, setNewFullName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState(creatableRoles[0] || 'Infermiere');
  const [newUserDeptId, setNewUserDeptId] = useState(activeDepartmentId || '');
  const [creatingUser, setCreatingUser] = useState(false);
  const [userCreateMsg, setUserCreateMsg] = useState('');
  const [userCreateErr, setUserCreateErr] = useState('');

  useEffect(() => {
    if (creatableRoles.length > 0 && !creatableRoles.includes(newUserRole)) {
      setNewUserRole(creatableRoles[0]);
    }
  }, [creatableRoles, newUserRole]);

  useEffect(() => {
    if (activeDepartmentId) {
      setNewUserDeptId(activeDepartmentId);
      if (canManageStructure) {
        loadRooms();
        loadClinicShares();
      }
    }
  }, [activeDepartmentId, clinics, canManageStructure]);

  useEffect(() => {
    if (!roomId) {
      setRoomOccupants([]);
      return;
    }
    supabase
      .from('clinics')
      .select('id, name, open_days, start_time, end_time, active')
      .eq('room_id', roomId)
      .eq('active', true)
      .then(({ data }) => setRoomOccupants(data || []));
  }, [roomId, clinics]);

  useEffect(() => {
    if (tab === 'closures' && canManageStructure) loadClosures();
    if (tab === 'users') loadUsersAndStats();
  }, [tab, activeDepartmentId, canManageStructure]);

  const liveConflict = useMemo(() => {
    if (toMin(endTime) <= toMin(startTime)) {
      return 'L’orario di fine deve essere successivo a quello di inizio.';
    }
    if (!roomId || !active) return null;

    const s = toMin(startTime);
    const e = toMin(endTime);
    const others = roomOccupants.filter((c) => c.id !== editId && c.active);

    for (const o of others) {
      const shared = (o.open_days || []).filter((d) => openDays.includes(d));
      if (shared.length > 0 && s < toMin(o.end_time) && toMin(o.start_time) < e) {
        return `Sovrapposizione rilevata: "${o.name}" occupa già questa stanza il ${fmtDays(shared)} dalle ${String(o.start_time).slice(0, 5)} alle ${String(o.end_time).slice(0, 5)}.`;
      }
    }
    return null;
  }, [roomId, active, startTime, endTime, openDays, roomOccupants, editId]);

  async function createDepartment(e) {
    e.preventDefault();
    if (!isCEO) return;
    setDeptMsg('');
    const fullName = `${deptName.trim()} — ${deptSite.trim()} (${deptHospital.trim()})`;
    const { data, error } = await supabase
      .from('departments')
      .insert({
        name: fullName,
        hospital: deptHospital.trim(),
        site: deptSite.trim(),
        description: `${deptHospital.trim()} • Plesso ${deptSite.trim()}`,
        active: true,
      })
      .select()
      .single();

    if (error) return setDeptMsg('Esiste già un reparto con questi dati.');
    setDeptName('');
    setDeptSite('');
    setDeptMsg(`Reparto "${fullName}" creato.`);
    if (onRefreshDepartments) await onRefreshDepartments();
    if (data && onSelectDepartment) onSelectDepartment(data.id);
  }

  async function loadRooms() {
    const { data } = await supabase
      .from('rooms')
      .select('*')
      .eq('department_id', activeDepartmentId)
      .order('name');
    setRooms(data || []);
  }

  async function loadClinicShares() {
    const ids = clinics.map((c) => c.id);
    if (!ids.length) return setAllSharedMap({});
    const { data } = await supabase
      .from('clinic_departments')
      .select('clinic_id, department_id')
      .in('clinic_id', ids);
    const map = {};
    (data || []).forEach((r) => {
      map[r.clinic_id] = [...(map[r.clinic_id] || []), r.department_id];
    });
    setAllSharedMap(map);
  }

  async function saveRoom(e) {
    e.preventDefault();
    if (!canManageStructure) return;
    setRoomMsg('');
    const payload = {
      name: roomName.trim(),
      description: roomDesc.trim() || null,
      color: roomColor,
      department_id: activeDepartmentId,
      active: true,
    };
    if (editRoomId) {
      await supabase.from('rooms').update(payload).eq('id', editRoomId);
      setRoomMsg('Stanza aggiornata.');
    } else {
      await supabase.from('rooms').insert(payload);
      setRoomMsg('Nuova stanza creata.');
    }
    setEditRoomId(null);
    setRoomName('');
    setRoomDesc('');
    setRoomColor(COLORS[(rooms.length * 3 + 1) % COLORS.length]);
    loadRooms();
    onRefreshClinics();
  }

  async function deleteRoom(id) {
    if (!canManageStructure) return;
    if (!window.confirm('Eliminare questa stanza?')) return;
    await supabase.from('rooms').delete().eq('id', id);
    loadRooms();
    onRefreshClinics();
  }

  function resetClinic() {
    setEditId(null);
    setName('');
    setRoomId('');
    setColor(COLORS[(clinics.length * 4 + 5) % COLORS.length]);
    setGridPos(clinics.length + 1);
    setOpenDays([1, 2, 3, 4, 5]);
    setStartTime('08:00');
    setEndTime('13:00');
    setSlotDur(15);
    setAllowExtra(true);
    setActive(true);
    setSharedDeptIds([]);
    setSaveErr('');
  }

  function startEditClinic(c) {
    setEditId(c.id);
    setName(c.name);
    setRoomId(c.room_id || '');
    setColor(c.color || COLORS[0]);
    setGridPos(c.grid_position || 1);
    setOpenDays(c.open_days || [1, 2, 3, 4, 5]);
    setStartTime(c.start_time.slice(0, 5));
    setEndTime(c.end_time.slice(0, 5));
    setSlotDur(c.slot_duration);
    setAllowExtra(c.allow_extra_slots);
    setActive(c.active);
    setSharedDeptIds(allSharedMap[c.id] || []);
    setMsg('');
    setSaveErr('');
  }

  async function saveClinic(e) {
    e.preventDefault();
    if (!canManageStructure) return;
    setMsg('');
    setSaveErr('');
    if (liveConflict) return setSaveErr(liveConflict);

    const payload = {
      name: name.trim(),
      department_id: activeDepartmentId,
      room_id: roomId || null,
      color,
      grid_position: Math.max(1, Number(gridPos) || 1),
      open_days: openDays,
      start_time: startTime,
      end_time: endTime,
      slot_duration: Number(slotDur),
      allow_extra_slots: allowExtra,
      active,
    };

    let savedId = editId;
    if (editId) {
      const { error } = await supabase.from('clinics').update(payload).eq('id', editId);
      if (error) return setSaveErr(error.message || 'Errore durante il salvataggio.');
      setMsg('Ambulatorio / Prestazione aggiornata.');
    } else {
      const { data, error } = await supabase.from('clinics').insert(payload).select().single();
      if (error) return setSaveErr(error.message || 'Errore durante il salvataggio.');
      savedId = data?.id;
      setMsg('Nuovo ambulatorio / prestazione creata.');
    }

    if (savedId) {
      await supabase.from('clinic_departments').delete().eq('clinic_id', savedId);
      const extra = sharedDeptIds.filter((id) => id !== activeDepartmentId);
      if (extra.length) {
        await supabase
          .from('clinic_departments')
          .insert(extra.map((d) => ({ clinic_id: savedId, department_id: d })));
      }
    }
    resetClinic();
    onRefreshClinics();
    loadClinicShares();
  }

  async function loadClosures() {
    const ids = clinics.map((c) => c.id);
    if (!ids.length) return setClosures([]);
    const { data } = await supabase
      .from('clinic_closures')
      .select('*, clinics(name)')
      .in('clinic_id', ids)
      .order('closure_date');
    setClosures(data || []);
    if (!closureClinicId && clinics.length) setClosureClinicId(clinics[0].id);
  }

  async function addClosure(e) {
    e.preventDefault();
    if (!canManageStructure || !closureClinicId || !closureDate) return;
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

  async function loadUsersAndStats() {
    const [{ data: profs }, { data: acc }, { data: ext }] = await Promise.all([
      supabase.from('profiles').select('*').order('full_name'),
      supabase.from('profile_departments').select('profile_id, department_id'),
      isCEO
        ? supabase.from('appointments').select('created_by').eq('is_extra_slot', true)
        : Promise.resolve({ data: [] }),
    ]);

    const allProfs = profs || [];
    const map = {};
    (acc || []).forEach((r) => {
      map[r.profile_id] = [...(map[r.profile_id] || []), r.department_id];
    });
    setUserExtraDepts(map);

    // Il CEO vede tutti; gli altri vedono gli utenti del reparto attivo (o dei reparti accessibili)
    if (isCEO) {
      setUsers(allProfs);
    } else {
      const allowedDeptIds = new Set(accessibleDepartments.map((d) => d.id));
      if (activeDepartmentId) allowedDeptIds.add(activeDepartmentId);

      const filtered = allProfs.filter((u) => {
        if (u.role === 'CEO') return false;
        const uDepts = [u.department_id, ...(map[u.id] || [])].filter(Boolean);
        return uDepts.some((dId) => allowedDeptIds.has(dId));
      });
      setUsers(filtered);
    }

    if (isCEO) {
      const cnt = {};
      (ext || []).forEach((r) => {
        if (r.created_by) cnt[r.created_by] = (cnt[r.created_by] || 0) + 1;
      });
      setExtraStats(
        Object.entries(cnt)
          .map(([uid, count]) => {
            const u = allProfs.find((p) => p.id === uid);
            return { name: u?.full_name || u?.username || 'Utente', count };
          })
          .sort((a, b) => b.count - a.count)
      );
    }
  }

  async function handleCreateUser(e) {
    e.preventDefault();
    setUserCreateMsg('');
    setUserCreateErr('');

    if (!creatableRoles.includes(newUserRole)) {
      setUserCreateErr('Non hai i permessi per assegnare questo ruolo.');
      return;
    }

    const cleanFullName = newFullName.trim();
    const cleanUsername = newUsername.trim().toLowerCase().replace(/\s+/g, '.');
    const cleanEmail =
      newEmail.trim().toLowerCase() || `${cleanUsername}@upoint.local`;
    const targetDept = isCEO
      ? newUserDeptId || activeDepartmentId || null
      : activeDepartmentId || profile.department_id || null;

    if (newUserPassword.length < 6) {
      setUserCreateErr('La password iniziale deve avere almeno 6 caratteri.');
      return;
    }

    setCreatingUser(true);

    try {
      const supabaseUrl = supabase.supabaseUrl || import.meta.env?.VITE_SUPABASE_URL;
      const supabaseKey = supabase.supabaseKey || import.meta.env?.VITE_SUPABASE_ANON_KEY;

      const tempAuthClient = createClient(supabaseUrl, supabaseKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });

      const { data: signUpData, error: signUpErr } = await tempAuthClient.auth.signUp({
        email: cleanEmail,
        password: newUserPassword,
        options: {
          data: {
            full_name: cleanFullName,
            username: cleanUsername,
            role: newUserRole,
          },
        },
      });

      if (signUpErr) {
        setCreatingUser(false);
        setUserCreateErr(signUpErr.message || 'Errore nella creazione account.');
        return;
      }

      const createdUserId = signUpData?.user?.id;
      if (createdUserId) {
        const profilePayload = {
          id: createdUserId,
          full_name: cleanFullName,
          username: cleanUsername,
          email: cleanEmail,
          role: newUserRole,
          department_id: targetDept,
          active: true,
          can_efficiency: false,
          is_coordinator: false,
        };

        const { error: upsertErr } = await supabase
          .from('profiles')
          .upsert(profilePayload, { onConflict: 'id' });

        if (upsertErr) {
          await supabase
            .from('profiles')
            .update({
              full_name: cleanFullName,
              username: cleanUsername,
              email: cleanEmail,
              role: newUserRole,
              department_id: targetDept,
              active: true,
            })
            .eq('id', createdUserId);
        }
      }

      setNewFullName('');
      setNewUsername('');
      setNewEmail('');
      setNewUserPassword('');
      setNewUserRole(creatableRoles[0] || 'Infermiere');
      setUserCreateMsg(`Utente "${cleanFullName}" (${newUserRole}) creato con successo.`);
      await loadUsersAndStats();
    } catch (err) {
      setUserCreateErr(err?.message || 'Errore imprevisto durante la creazione.');
    } finally {
      setCreatingUser(false);
    }
  }

  // Verifica quali ruoli l'operatore corrente può assegnare a un utente esistente
  function getEditableRolesForTarget(targetUser) {
    if (isCEO) return ALL_ROLES;
    if (targetUser.role === 'CEO' || targetUser.can_efficiency) return null;

    if (isPrimario) {
      if (DOCTOR_ROLES.includes(targetUser.role)) return DOCTOR_ROLES;
      if (NURSE_ROLES.includes(targetUser.role)) return NURSE_ROLES;
      return null;
    }

    if (isCoordinator) {
      if (NURSE_ROLES.includes(targetUser.role)) return NURSE_ROLES;
      return null;
    }

    // Medico Master e Infermiere Master NON possono dare promozioni
    return null;
  }

  async function updateUser(targetUser, updates) {
    const cleanUpdates = { ...updates };

    // Solo il CEO può modificare il Flag Primario
    if ('can_efficiency' in cleanUpdates && !isCEO) {
      delete cleanUpdates.can_efficiency;
    }

    // Solo CEO o Primario possono modificare il Flag Coordinatore (e solo su infermieri)
    if ('is_coordinator' in cleanUpdates) {
      const nextRole = cleanUpdates.role || targetUser.role;
      if ((!isCEO && !isPrimario) || !NURSE_ROLES.includes(nextRole)) {
        cleanUpdates.is_coordinator = false;
      }
    }

    // Se un utente cambia ruolo e non è più infermiere, azzera il flag Coordinatore
    if ('role' in cleanUpdates && !NURSE_ROLES.includes(cleanUpdates.role)) {
      cleanUpdates.is_coordinator = false;
    }

    if (Object.keys(cleanUpdates).length === 0) return;

    await supabase.from('profiles').update(cleanUpdates).eq('id', targetUser.id);
    setUsers((prev) =>
      prev.map((u) => (u.id === targetUser.id ? { ...u, ...cleanUpdates } : u))
    );
  }

  async function toggleUserExtraDept(uid, deptId) {
    const has = (userExtraDepts[uid] || []).includes(deptId);
    if (has) {
      await supabase
        .from('profile_departments')
        .delete()
        .eq('profile_id', uid)
        .eq('department_id', deptId);
      setUserExtraDepts((p) => ({
        ...p,
        [uid]: (p[uid] || []).filter((id) => id !== deptId),
      }));
    } else {
      await supabase
        .from('profile_departments')
        .insert({ profile_id: uid, department_id: deptId });
      setUserExtraDepts((p) => ({
        ...p,
        [uid]: [...(p[uid] || []), deptId],
      }));
    }
  }

  const roomMap = Object.fromEntries(rooms.map((r) => [r.id, r]));
  const deptMap = Object.fromEntries(departments.map((d) => [d.id, d.name]));
  const flaggableDepts = isCEO ? departments : accessibleDepartments;
  const otherDepts = departments.filter((d) => d.id !== activeDepartmentId);
  const activeDeptName = deptMap[activeDepartmentId] || 'Reparto';
  const selectedRoomObj = roomMap[roomId] || null;
  const otherOccupantsInRoom = roomOccupants.filter((o) => o.id !== editId);
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=16&data=${encodeURIComponent(APP_URL)}`;

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        {isCEO && (
          <button
            type="button"
            className={`up-btn ${tab === 'departments' ? 'primary' : 'outline'}`}
            style={{ flex: 1, minWidth: 90 }}
            onClick={() => setTab('departments')}
          >
            Reparti
          </button>
        )}
        {canManageStructure && (
          <>
            <button
              type="button"
              className={`up-btn ${tab === 'rooms' ? 'primary' : 'outline'}`}
              style={{ flex: 1, minWidth: 90 }}
              onClick={() => setTab('rooms')}
            >
              Stanze
            </button>
            <button
              type="button"
              className={`up-btn ${tab === 'clinics' ? 'primary' : 'outline'}`}
              style={{ flex: 1, minWidth: 90 }}
              onClick={() => setTab('clinics')}
            >
              Ambulatori
            </button>
            <button
              type="button"
              className={`up-btn ${tab === 'closures' ? 'primary' : 'outline'}`}
              style={{ flex: 1, minWidth: 90 }}
              onClick={() => setTab('closures')}
            >
              Chiusure
            </button>
          </>
        )}
        <button
          type="button"
          className={`up-btn ${tab === 'users' ? 'primary' : 'outline'}`}
          style={{ flex: 1, minWidth: 110 }}
          onClick={() => setTab('users')}
        >
          {isCEO ? 'Utenti & Ruoli' : 'Personale & Accessi'}
        </button>
        <button
          type="button"
          className={`up-btn ${tab === 'qr' ? 'primary' : 'outline'}`}
          style={{ flex: 1, minWidth: 90 }}
          onClick={() => setTab('qr')}
        >
          QR Code
        </button>
      </div>

      {tab === 'departments' && isCEO && (
        <div>
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>Nuovo Ospedale / Plesso / Reparto</h3>
            <form onSubmit={createDepartment} className="up-form">
              <label className="up-label">
                Ospedale / Azienda
                <input
                  className="up-input"
                  value={deptHospital}
                  onChange={(e) => setDeptHospital(e.target.value)}
                  required
                />
              </label>
              <label className="up-label">
                Plesso
                <input
                  className="up-input"
                  placeholder="es. Villa Scassi"
                  value={deptSite}
                  onChange={(e) => setDeptSite(e.target.value)}
                  required
                />
              </label>
              <label className="up-label">
                Reparto
                <input
                  className="up-input"
                  placeholder="es. Oncologia"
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
            <h3 style={{ marginTop: 0 }}>Reparti ({departments.length})</h3>
            {departments.map((d) => (
              <div
                key={d.id}
                className="patient-header"
                style={{ padding: '10px 0', borderTop: '1px solid #27272a' }}
              >
                <div>
                  <strong>{d.name}</strong>
                  {d.id === activeDepartmentId && (
                    <span className="tag done" style={{ marginLeft: 8 }}>
                      Attivo
                    </span>
                  )}
                </div>
                {d.id !== activeDepartmentId && (
                  <button
                    type="button"
                    className="up-btn outline"
                    style={{ padding: '5px 10px', fontSize: 12 }}
                    onClick={() => onSelectDepartment?.(d.id)}
                  >
                    Apri
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'rooms' && canManageStructure && (
        <div>
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>
              {editRoomId ? 'Modifica Stanza' : `Nuova Stanza — ${activeDeptName}`}
            </h3>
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
              <ColorPickerField
                label="Colore Stanza (1° colore)"
                value={roomColor}
                onChange={setRoomColor}
              />
              <label className="up-label">
                Note / Piano
                <input
                  className="up-input"
                  value={roomDesc}
                  onChange={(e) => setRoomDesc(e.target.value)}
                />
              </label>
              {roomMsg && <div className="up-alert success">{roomMsg}</div>}
              <div style={{ display: 'flex', gap: 8 }}>
                {editRoomId && (
                  <button
                    type="button"
                    className="up-btn outline"
                    onClick={() => {
                      setEditRoomId(null);
                      setRoomName('');
                      setRoomDesc('');
                    }}
                  >
                    Annulla
                  </button>
                )}
                <button type="submit" className="up-btn primary" style={{ flex: 1 }}>
                  {editRoomId ? 'Salva Stanza' : 'Crea Stanza'}
                </button>
              </div>
            </form>
          </div>

          {rooms.map((r) => (
            <div
              key={r.id}
              className="up-card"
              style={{ borderLeft: `4px solid ${r.color || '#3b82f6'}` }}
            >
              <div className="patient-header">
                <div>
                  <strong>{r.name}</strong>
                  {r.description && (
                    <div className="up-muted" style={{ fontSize: 12 }}>
                      {r.description}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="up-btn outline"
                    style={{ padding: '5px 10px', fontSize: 12 }}
                    onClick={() => {
                      setEditRoomId(r.id);
                      setRoomName(r.name);
                      setRoomDesc(r.description || '');
                      setRoomColor(r.color || COLORS[0]);
                    }}
                  >
                    Modifica
                  </button>
                  <button
                    type="button"
                    className="up-btn outline"
                    style={{ padding: '5px 10px', fontSize: 12, color: '#fca5a5' }}
                    onClick={() => deleteRoom(r.id)}
                  >
                    Elimina
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'clinics' && canManageStructure && (
        <div>
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>
              {editId
                ? 'Modifica Ambulatorio / Prestazione'
                : `Nuovo Ambulatorio / Prestazione — ${activeDeptName}`}
            </h3>
            <form onSubmit={saveClinic} className="up-form">
              <label className="up-label">
                Nome Ambulatorio / Prestazione
                <input
                  className="up-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>

              <label className="up-label">
                Stanza fisica (1° colore)
                <select
                  className="up-select"
                  value={roomId}
                  onChange={(e) => {
                    setRoomId(e.target.value);
                    setSaveErr('');
                  }}
                >
                  <option value="">— Nessuna stanza —</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>

              {roomId && (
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
                    Occupazione attuale di {selectedRoomObj?.name || 'questa stanza'}:
                  </div>
                  {otherOccupantsInRoom.length === 0 ? (
                    <span className="up-muted">
                      Stanza completamente libera in tutti i giorni e orari.
                    </span>
                  ) : (
                    otherOccupantsInRoom.map((o) => (
                      <div key={o.id} className="up-muted">
                        • <strong>{o.name}</strong>: {fmtDays(o.open_days)} (
                        {String(o.start_time).slice(0, 5)}–{String(o.end_time).slice(0, 5)})
                      </div>
                    ))
                  )}
                </div>
              )}

              <ColorPickerField
                label="Colore Attività (2° colore)"
                value={color}
                onChange={setColor}
              />

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 12px',
                  background: '#18181d',
                  borderRadius: 10,
                  border: '1px solid #27272a',
                }}
              >
                <span
                  style={{
                    width: 52,
                    height: 10,
                    borderRadius: 4,
                    background: selectedRoomObj
                      ? `linear-gradient(90deg, ${selectedRoomObj.color || '#2563eb'} 50%, ${color} 50%)`
                      : color,
                  }}
                />
                <span className="up-muted" style={{ fontSize: 12 }}>
                  Anteprima doppia banda:{' '}
                  {selectedRoomObj ? `${selectedRoomObj.name} + Attività` : 'Solo Attività'}
                </span>
              </div>

              <div className="day-pills">
                {DAYS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={`day-pill ${openDays.includes(d.id) ? 'active' : ''}`}
                    onClick={() =>
                      setOpenDays((p) =>
                        p.includes(d.id) ? p.filter((x) => x !== d.id) : [...p, d.id].sort()
                      )
                    }
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label className="up-label">
                  Inizio
                  <input
                    type="time"
                    className="up-input"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                  />
                </label>
                <label className="up-label">
                  Fine
                  <input
                    type="time"
                    className="up-input"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label className="up-label">
                  Slot (min)
                  <select
                    className="up-select"
                    value={slotDur}
                    onChange={(e) => setSlotDur(e.target.value)}
                  >
                    {[15, 20, 30, 45, 60].map((m) => (
                      <option key={m} value={m}>
                        {m} min
                      </option>
                    ))}
                  </select>
                </label>
                <label className="up-label">
                  Ordine (1, 2, 3...)
                  <input
                    type="number"
                    min="1"
                    className="up-input"
                    value={gridPos}
                    onChange={(e) => setGridPos(e.target.value)}
                    required
                  />
                </label>
              </div>

              {otherDepts.length > 0 && (
                <div
                  style={{
                    padding: 10,
                    background: '#18181d',
                    borderRadius: 10,
                    border: '1px solid #27272a',
                  }}
                >
                  <span className="up-label" style={{ marginBottom: 6 }}>
                    Condividi con altri reparti
                  </span>
                  {otherDepts.map((d) => (
                    <label
                      key={d.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 13,
                        marginTop: 4,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={sharedDeptIds.includes(d.id)}
                        onChange={() =>
                          setSharedDeptIds((p) =>
                            p.includes(d.id) ? p.filter((x) => x !== d.id) : [...p, d.id]
                          )
                        }
                      />
                      {d.name}
                    </label>
                  ))}
                </div>
              )}

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={allowExtra}
                  onChange={(e) => setAllowExtra(e.target.checked)}
                />
                Consenti Extra Slot
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />
                Ambulatorio attivo
              </label>

              {liveConflict && <div className="up-alert error">{liveConflict}</div>}
              {!liveConflict && saveErr && <div className="up-alert error">{saveErr}</div>}
              {msg && <div className="up-alert success">{msg}</div>}

              <div style={{ display: 'flex', gap: 8 }}>
                {editId && (
                  <button type="button" className="up-btn outline" onClick={resetClinic}>
                    Annulla
                  </button>
                )}
                <button
                  type="submit"
                  className="up-btn primary"
                  style={{ flex: 1 }}
                  disabled={!!liveConflict}
                >
                  {editId ? 'Salva modifiche' : 'Crea Ambulatorio'}
                </button>
              </div>
            </form>
          </div>

          {clinics.map((c) => {
            const r = roomMap[c.room_id] || c.rooms;
            const ext = c.department_id !== activeDepartmentId;
            return (
              <div key={c.id} className="patient-row">
                <div className="patient-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span
                      style={{
                        width: 24,
                        height: 14,
                        borderRadius: 4,
                        background: r
                          ? `linear-gradient(90deg, ${r.color || '#3b82f6'} 50%, ${c.color} 50%)`
                          : c.color,
                        display: 'inline-block',
                      }}
                    />
                    <div>
                      <strong>{c.name}</strong>
                      {r && (
                        <span
                          className="tag"
                          style={{
                            background: 'rgba(250,204,21,0.14)',
                            color: '#facc15',
                            marginLeft: 6,
                          }}
                        >
                          {r.name}
                        </span>
                      )}
                      {(ext || (allSharedMap[c.id] || []).length > 0) && (
                        <span className="tag done" style={{ marginLeft: 6 }}>
                          Condivisa
                        </span>
                      )}
                      <div className="up-muted" style={{ fontSize: 12 }}>
                        {fmtDays(c.open_days)} • {c.start_time.slice(0, 5)}–
                        {c.end_time.slice(0, 5)} • {c.slot_duration} min
                      </div>
                    </div>
                  </div>
                  {(!ext || isCEO) && (
                    <button
                      type="button"
                      className="up-btn outline"
                      style={{ padding: '6px 10px', fontSize: 12 }}
                      onClick={() => startEditClinic(c)}
                    >
                      Modifica
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'closures' && canManageStructure && (
        <div>
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>Chiudi ambulatorio</h3>
            <form onSubmit={addClosure} className="up-form">
              <select
                className="up-select"
                value={closureClinicId}
                onChange={(e) => setClosureClinicId(e.target.value)}
              >
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                className="up-input"
                value={closureDate}
                onChange={(e) => setClosureDate(e.target.value)}
                required
              />
              <input
                className="up-input"
                placeholder="Motivo (opzionale)"
                value={closureReason}
                onChange={(e) => setClosureReason(e.target.value)}
              />
              <button type="submit" className="up-btn danger full">
                Chiudi in questa data
              </button>
            </form>
          </div>
          {closures.map((cl) => (
            <div key={cl.id} className="patient-row">
              <div className="patient-header">
                <div>
                  <strong>{cl.clinics?.name}</strong> — {formatDateIT(cl.closure_date)}
                  <div className="up-muted" style={{ fontSize: 12 }}>
                    {cl.reason}
                  </div>
                </div>
                <button
                  type="button"
                  className="up-btn outline"
                  style={{ padding: '5px 10px', fontSize: 12 }}
                  onClick={async () => {
                    await supabase.from('clinic_closures').delete().eq('id', cl.id);
                    loadClosures();
                  }}
                >
                  Rimuovi
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <div>
          {isCEO && (
            <div className="up-card">
              <h3 style={{ marginTop: 0 }}>Extra Slot</h3>
              {extraStats.length === 0 ? (
                <p className="up-muted">Nessun extra slot registrato.</p>
              ) : (
                extraStats.map((s) => (
                  <div
                    key={s.name}
                    className="patient-header"
                    style={{ padding: '6px 0', borderBottom: '1px solid #27272a' }}
                  >
                    <span>{s.name}</span>
                    <span className="tag extra">{s.count} extra</span>
                  </div>
                ))
              )}
            </div>
          )}

          {/* INSERIMENTO NUOVO UTENTE (secondo i ruoli consentiti al proprio livello) */}
          {creatableRoles.length > 0 && (
            <div className="up-card" style={{ borderColor: 'rgba(250, 204, 21, 0.35)' }}>
              <h3 style={{ marginTop: 0 }}>Inserisci Nuovo Operatore — {activeDeptName}</h3>
              <form onSubmit={handleCreateUser} className="up-form">
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label className="up-label">
                    Nome e Cognome *
                    <input
                      className="up-input"
                      placeholder="es. Dott. Mario Rossi"
                      value={newFullName}
                      onChange={(e) => setNewFullName(e.target.value)}
                      required
                    />
                  </label>
                  <label className="up-label">
                    Username *
                    <input
                      className="up-input"
                      placeholder="es. mario.rossi"
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      required
                    />
                  </label>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label className="up-label">
                    Email (opzionale)
                    <input
                      type="email"
                      className="up-input"
                      placeholder="es. mario.rossi@ospedale.it"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                    />
                  </label>
                  <label className="up-label">
                    Password iniziale *
                    <input
                      type="password"
                      className="up-input"
                      placeholder="Minimo 6 caratteri"
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      required
                    />
                  </label>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: isCEO ? '1fr 1fr' : '1fr',
                    gap: 10,
                  }}
                >
                  <label className="up-label">
                    Ruolo iniziale
                    <select
                      className="up-select"
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value)}
                    >
                      {creatableRoles.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>

                  {isCEO && (
                    <label className="up-label">
                      Reparto assegnato
                      <select
                        className="up-select"
                        value={newUserDeptId}
                        onChange={(e) => setNewUserDeptId(e.target.value)}
                      >
                        <option value="">— Seleziona reparto —</option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                {userCreateErr && <div className="up-alert error">{userCreateErr}</div>}
                {userCreateMsg && <div className="up-alert success">{userCreateMsg}</div>}

                <button type="submit" className="up-btn primary full" disabled={creatingUser}>
                  {creatingUser ? 'Creazione in corso...' : '+ Crea Account Operatore'}
                </button>
              </form>
            </div>
          )}

          {/* ELENCO OPERATORI E PROMOZIONI */}
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>
              {isCEO
                ? `Utenti, Ruoli & Flag (${users.length})`
                : isPrimario
                ? `Personale & Promozioni Master / Coordinatore (${users.length})`
                : isCoordinator
                ? `Personale & Autenticazione Infermieri Master (${users.length})`
                : `Personale del Reparto (${users.length})`}
            </h3>

            {users.map((u) => {
              const extraList = userExtraDepts[u.id] || [];
              const otherFlag = flaggableDepts.filter((d) => d.id !== u.department_id);
              const isTargetPrimario = Boolean(u.can_efficiency);
              const isTargetCoordinator =
                Boolean(u.is_coordinator) && NURSE_ROLES.includes(u.role);
              const editableRoles = getEditableRolesForTarget(u);
              const canToggleCoordinator =
                (isCEO || isPrimario) && NURSE_ROLES.includes(u.role);

              return (
                <div
                  key={u.id}
                  style={{
                    padding: '12px 0',
                    borderBottom: '1px solid #27272a',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div className="patient-header">
                    <div>
                      <strong>{u.full_name || u.username}</strong>
                      {isTargetPrimario && (
                        <span
                          className="tag"
                          style={{
                            marginLeft: 8,
                            background: 'rgba(250, 204, 21, 0.16)',
                            color: '#facc15',
                            border: '1px solid rgba(250, 204, 21, 0.4)',
                          }}
                        >
                          Primario
                        </span>
                      )}
                      {isTargetCoordinator && (
                        <span
                          className="tag"
                          style={{
                            marginLeft: 8,
                            background: 'rgba(56, 189, 248, 0.16)',
                            color: '#7dd3fc',
                            border: '1px solid rgba(56, 189, 248, 0.4)',
                          }}
                        >
                          Coordinatore
                        </span>
                      )}
                      <div className="up-muted" style={{ fontSize: 12 }}>
                        {u.username} • {u.role}
                      </div>
                    </div>

                    {isCEO && (
                      <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input
                          type="checkbox"
                          checked={!!u.active}
                          onChange={(e) => updateUser(u, { active: e.target.checked })}
                        />
                        Attivo
                      </label>
                    )}
                  </div>

                  {/* FLAG PRIMARIO: VISIBILE E MODIFICABILE SOLO DAL CEO */}
                  {isCEO && u.role !== 'CEO' && (
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 13,
                        fontWeight: 600,
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: isTargetPrimario ? 'rgba(250, 204, 21, 0.1)' : '#18181d',
                        border: isTargetPrimario
                          ? '1px solid rgba(250, 204, 21, 0.4)'
                          : '1px solid #27272a',
                        color: isTargetPrimario ? '#fde047' : '#d4d4d8',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isTargetPrimario}
                        onChange={(e) => updateUser(u, { can_efficiency: e.target.checked })}
                      />
                      Flag Primario (solo CEO): abilita Efficientamento &amp; Promozioni Master
                    </label>
                  )}

                  {/* FLAG COORDINATORE: METTIBILE DA CEO E DA PRIMARIO SU UN INFERMIERE */}
                  {canToggleCoordinator && (
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 13,
                        fontWeight: 600,
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: isTargetCoordinator ? 'rgba(56, 189, 248, 0.1)' : '#18181d',
                        border: isTargetCoordinator
                          ? '1px solid rgba(56, 189, 248, 0.4)'
                          : '1px solid #27272a',
                        color: isTargetCoordinator ? '#7dd3fc' : '#d4d4d8',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isTargetCoordinator}
                        onChange={(e) => updateUser(u, { is_coordinator: e.target.checked })}
                      />
                      Flag Coordinatore: abilita inserimento infermieri e autenticazione Infermieri Master
                    </label>
                  )}

                  {/* PROMOZIONI / RUOLO (CEO = tutti, Primario = Master medici/infermieri, Coordinatore = Infermieri Master, Master = nessuna promozione) */}
                  {isCEO ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <select
                        className="up-select"
                        value={u.department_id || ''}
                        onChange={(e) =>
                          updateUser(u, { department_id: e.target.value || null })
                        }
                      >
                        <option value="">— Reparto —</option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                      <select
                        className="up-select"
                        value={u.role || 'Medico'}
                        onChange={(e) => updateUser(u, { role: e.target.value })}
                      >
                        {ALL_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : editableRoles ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="up-muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                        Qualifica / Promozione:
                      </span>
                      <select
                        className="up-select"
                        style={{ flex: 1 }}
                        value={u.role}
                        onChange={(e) => updateUser(u, { role: e.target.value })}
                      >
                        {editableRoles.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  {(isCEO || isPrimario) && otherFlag.length > 0 && u.role !== 'CEO' && (
                    <div
                      style={{
                        background: '#18181d',
                        padding: 8,
                        borderRadius: 10,
                        border: '1px solid #27272a',
                      }}
                    >
                      <span
                        className="up-muted"
                        style={{ fontSize: 11, display: 'block', marginBottom: 4 }}
                      >
                        Accesso aggiuntivo ad altri reparti:
                      </span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        {otherFlag.map((d) => (
                          <label
                            key={d.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              fontSize: 12,
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={extraList.includes(d.id)}
                              onChange={() => toggleUserExtraDept(u.id, d.id)}
                            />
                            {d.name}
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'qr' && (
        <div className="up-card" style={{ textAlign: 'center' }}>
          <h3 style={{ marginTop: 0 }}>Installa Upoint</h3>
          <div
            style={{
              background: '#ffffff',
              padding: 14,
              borderRadius: 16,
              display: 'inline-block',
              margin: '12px 0',
            }}
          >
            <img
              src={qrSrc}
              alt="QR Code Upoint"
              style={{ width: 220, height: 220, display: 'block' }}
            />
          </div>
          <button
            type="button"
            className="up-btn primary full"
            onClick={async () => {
              await navigator.clipboard.writeText(APP_URL);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? '✓ Link copiato!' : 'Copia link app'}
          </button>
        </div>
      )}
    </div>
  );
}
