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
  '#2563eb', '#16a34a', '#9333ea', '#ea580c',
  '#0891b2', '#db2777', '#4f46e5', '#0f766e',
];

const ROLES = ['CEO', 'Medico Master', 'Medico', 'Infermiere Master', 'Infermiere'];
const APP_URL = 'https://upoint-urooncologia.vercel.app/';

export default function AdminPanel({ clinics, profile, onRefreshClinics }) {
  const isCEO = profile?.role === 'CEO';
  const [tab, setTab] = useState('clinics'); // 'clinics' | 'closures' | 'users' | 'qr'
  const [copied, setCopied] = useState(false);

  // Stato form Ambulatorio
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#2563eb');
  const [gridPosition, setGridPosition] = useState(1);
  const [openDays, setOpenDays] = useState([1, 2, 3, 4, 5]);
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('13:00');
  const [slotDuration, setSlotDuration] = useState(15);
  const [allowExtra, setAllowExtra] = useState(true);
  const [active, setActive] = useState(true);
  const [msg, setMsg] = useState('');

  // Stato Chiusure
  const [closures, setClosures] = useState([]);
  const [closureClinicId, setClosureClinicId] = useState('');
  const [closureDate, setClosureDate] = useState('');
  const [closureReason, setClosureReason] = useState('');

  // Stato Utenti & Extra Slot (solo CEO)
  const [users, setUsers] = useState([]);
  const [extraStats, setExtraStats] = useState([]);

  useEffect(() => {
    if (tab === 'closures') loadClosures();
    if (tab === 'users' && isCEO) loadUsersAndStats();
  }, [tab]);

  function resetClinicForm() {
    setEditingId(null);
    setName('');
    setColor(COLOR_PRESETS[clinics.length % COLOR_PRESETS.length]);
    setGridPosition(Math.min(8, clinics.length + 1));
    setOpenDays([1, 2, 3, 4, 5]);
    setStartTime('08:00');
    setEndTime('13:00');
    setSlotDuration(15);
    setAllowExtra(true);
    setActive(true);
  }

  function startEditClinic(c) {
    setEditingId(c.id);
    setName(c.name);
    setColor(c.color);
    setGridPosition(c.grid_position);
    setOpenDays(c.open_days || [1, 2, 3, 4, 5]);
    setStartTime(c.start_time.slice(0, 5));
    setEndTime(c.end_time.slice(0, 5));
    setSlotDuration(c.slot_duration);
    setAllowExtra(c.allow_extra_slots);
    setActive(c.active);
    setMsg('');
  }

  function toggleDay(dayId) {
    setOpenDays((prev) =>
      prev.includes(dayId) ? prev.filter((d) => d !== dayId) : [...prev, dayId].sort()
    );
  }

  async function saveClinic(e) {
    e.preventDefault();
    setMsg('');
    const payload = {
      name: name.trim(),
      color,
      grid_position: Number(gridPosition),
      open_days: openDays,
      start_time: startTime,
      end_time: endTime,
      slot_duration: Number(slotDuration),
      allow_extra_slots: allowExtra,
      active,
    };

    if (editingId) {
      await supabase.from('clinics').update(payload).eq('id', editingId);
      setMsg('Ambulatorio aggiornato.');
    } else {
      await supabase.from('clinics').insert(payload);
      setMsg('Nuovo ambulatorio creato.');
    }
    resetClinicForm();
    onRefreshClinics();
  }

  async function loadClosures() {
    const { data } = await supabase
      .from('clinic_closures')
      .select('*, clinics(name)')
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

  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=16&data=${encodeURIComponent(APP_URL)}`;

  return (
    <div>
      {/* MENU SEZIONI */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        <button
          className={`up-btn ${tab === 'clinics' ? 'primary' : 'outline'}`}
          style={{ flex: 1, minWidth: 100 }}
          onClick={() => setTab('clinics')}
        >
          Ambulatori
        </button>
        <button
          className={`up-btn ${tab === 'closures' ? 'primary' : 'outline'}`}
          style={{ flex: 1, minWidth: 100 }}
          onClick={() => setTab('closures')}
        >
          Chiusure
        </button>
        {isCEO && (
          <button
            className={`up-btn ${tab === 'users' ? 'primary' : 'outline'}`}
            style={{ flex: 1, minWidth: 100 }}
            onClick={() => setTab('users')}
          >
            Utenti & Extra
          </button>
        )}
        <button
          className={`up-btn ${tab === 'qr' ? 'primary' : 'outline'}`}
          style={{ flex: 1, minWidth: 100 }}
          onClick={() => setTab('qr')}
        >
          QR Code
        </button>
      </div>

      {/* TAB 1: AMBULATORI */}
      {tab === 'clinics' && (
        <div>
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>
              {editingId ? 'Modifica Ambulatorio' : 'Nuovo Ambulatorio'}
            </h3>
            <form onSubmit={saveClinic} className="up-form">
              <label className="up-label">
                Nome Stanza / Ambulatorio
                <input
                  className="up-input"
                  placeholder="es. Uro-Oncologia"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>

              <div>
                <span className="up-label" style={{ marginBottom: 6 }}>Colore nella griglia</span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        background: c,
                        border: color === c ? '3px solid #facc15' : '2px solid #27272a',
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                </div>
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
                  Posizione griglia (1-8)
                  <select className="up-select" value={gridPosition} onChange={(e) => setGridPosition(e.target.value)}>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={n}>Casella {n}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                <input type="checkbox" checked={allowExtra} onChange={(e) => setAllowExtra(e.target.checked)} />
                Consenti Extra Slot in caso di saturazione
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                Ambulatorio attivo e visibile nella Home
              </label>

              {msg && <div className="up-alert success">{msg}</div>}

              <div style={{ display: 'flex', gap: 10 }}>
                {editingId && (
                  <button type="button" className="up-btn outline" onClick={resetClinicForm}>
                    Annulla
                  </button>
                )}
                <button type="submit" className="up-btn primary" style={{ flex: 1 }}>
                  {editingId ? 'Salva modifiche' : 'Crea Ambulatorio'}
                </button>
              </div>
            </form>
          </div>

          {clinics.map((c) => (
            <div key={c.id} className="patient-row">
              <div className="patient-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 16, height: 16, borderRadius: 4, background: c.color, display: 'inline-block' }} />
                  <div>
                    <strong>{c.name}</strong> {!c.active && <span className="tag warn">Disattivo</span>}
                    <div className="up-muted" style={{ fontSize: 12 }}>
                      {c.start_time.slice(0, 5)}–{c.end_time.slice(0, 5)} • {c.slot_duration} min • Casella {c.grid_position}
                    </div>
                  </div>
                </div>
                <button className="up-btn outline" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => startEditClinic(c)}>
                  Modifica
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: CHIUSURE E FERIE */}
      {tab === 'closures' && (
        <div>
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>Chiudi un ambulatorio</h3>
            <form onSubmit={addClosure} className="up-form">
              <label className="up-label">
                Ambulatorio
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
              <button type="submit" className="up-btn danger full">Chiudi ambulatorio in questa data</button>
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

      {/* TAB 3: UTENTI & EXTRA SLOT (SOLO CEO) */}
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
              <div key={u.id} style={{ padding: '10px 0', borderBottom: '1px solid #27272a', display: 'flex', flexDirection: 'column', gap: 8 }}>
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
                <select
                  className="up-select"
                  value={u.role || 'Medico'}
                  onChange={(e) => updateUser(u.id, { role: e.target.value })}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: QR CODE UFFICIALE PER I COLLEGHI */}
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
