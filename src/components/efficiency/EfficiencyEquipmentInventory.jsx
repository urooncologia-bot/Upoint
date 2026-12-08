import React, { useState, useMemo } from 'react';
import { supabase } from '../../services/supabaseClient';

const ASSET_CATEGORIES = [
  'PC & Informatica',
  'Colonne Endoscopiche',
  'Ecografi',
  'Arco a C (Brillanza)',
  'Fonti Luce',
  'Lettini',
  'Sedie',
  'Tavoli',
  'Armadi',
  'Altro Presidio / Apparecchiatura',
];

const STATUS_OPTIONS = [
  { id: 'in_servizio', label: 'In servizio', color: '#86efac', bg: 'rgba(34, 197, 94, 0.16)' },
  { id: 'manutenzione', label: 'In manutenzione', color: '#fcd34d', bg: 'rgba(245, 158, 11, 0.16)' },
  { id: 'dismesso', label: 'Fuori servizio', color: '#fca5a5', bg: 'rgba(239, 68, 68, 0.18)' },
];

export default function EfficiencyEquipmentInventory({
  departmentId,
  rooms = [],
  devices = [],
  canEdit = false,
  onRefresh,
}) {
  const [editId, setEditId] = useState(null);
  const [assetCode, setAssetCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState(ASSET_CATEGORIES[0]);
  const [roomId, setRoomId] = useState('');
  const [status, setStatus] = useState('in_servizio');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Filtri elenco
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('ALL');
  const [filterRoom, setFilterRoom] = useState('ALL');

  const roomMap = useMemo(
    () => Object.fromEntries(rooms.map((r) => [r.id, r])),
    [rooms]
  );

  const stats = useMemo(() => {
    const total = devices.length;
    const activeCount = devices.filter((d) => (d.status || 'in_servizio') === 'in_servizio').length;
    const maintCount = devices.filter((d) => d.status === 'manutenzione').length;
    const assignedCount = devices.filter((d) => d.room_id && (d.status || 'in_servizio') === 'in_servizio').length;
    return { total, activeCount, maintCount, assignedCount };
  }, [devices]);

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return devices.filter((d) => {
      if (filterCategory !== 'ALL' && (d.category || 'Altro Presidio / Apparecchiatura') !== filterCategory) {
        return false;
      }
      if (filterRoom === 'UNASSIGNED' && d.room_id) return false;
      if (filterRoom !== 'ALL' && filterRoom !== 'UNASSIGNED' && d.room_id !== filterRoom) {
        return false;
      }
      if (!q) return true;
      const roomName = d.room_id ? (roomMap[d.room_id]?.name || '') : '';
      return (
        String(d.asset_code || '').toLowerCase().includes(q) ||
        String(d.name || '').toLowerCase().includes(q) ||
        String(d.category || '').toLowerCase().includes(q) ||
        String(d.notes || '').toLowerCase().includes(q) ||
        roomName.toLowerCase().includes(q)
      );
    });
  }, [devices, filterCategory, filterRoom, searchQuery, roomMap]);

  function resetForm() {
    setEditId(null);
    setAssetCode('');
    setName('');
    setCategory(ASSET_CATEGORIES[0]);
    setRoomId('');
    setStatus('in_servizio');
    setNotes('');
    setErr('');
  }

  function startEdit(d) {
    setEditId(d.id);
    setAssetCode(d.asset_code || '');
    setName(d.name || '');
    setCategory(d.category || ASSET_CATEGORIES[0]);
    setRoomId(d.room_id || '');
    setStatus(d.status || 'in_servizio');
    setNotes(d.notes || '');
    setMsg('');
    setErr('');
  }

  async function syncRoomDeviceLink(deviceId, targetRoomId, targetStatus) {
    await supabase.from('room_devices').delete().eq('device_id', deviceId);
    if (targetRoomId && targetStatus === 'in_servizio') {
      await supabase.from('room_devices').insert({
        room_id: targetRoomId,
        device_id: deviceId,
      });
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!canEdit || !departmentId) return;
    setSaving(true);
    setMsg('');
    setErr('');

    const payload = {
      department_id: departmentId,
      asset_code: assetCode.trim().toUpperCase() || null,
      name: name.trim(),
      category,
      room_id: roomId || null,
      status,
      notes: notes.trim() || null,
      active: status !== 'dismesso',
    };

    let savedId = editId;
    if (editId) {
      const { error } = await supabase
        .from('department_devices')
        .update(payload)
        .eq('id', editId);
      if (error) {
        setSaving(false);
        return setErr(error.message || 'Errore durante l’aggiornamento.');
      }
      setMsg('Apparecchiatura / arredo aggiornato.');
    } else {
      const { data, error } = await supabase
        .from('department_devices')
        .insert(payload)
        .select('id')
        .single();
      if (error) {
        setSaving(false);
        return setErr(error.message || 'Errore durante l’inserimento.');
      }
      savedId = data?.id;
      setMsg('Apparecchiatura / arredo inserito a inventario.');
    }

    if (savedId) {
      await syncRoomDeviceLink(savedId, payload.room_id, payload.status);
    }

    setSaving(false);
    resetForm();
    if (onRefresh) await onRefresh();
  }

  async function handleQuickRoomChange(device, newRoomId) {
    if (!canEdit) return;
    const cleanRoom = newRoomId || null;
    await supabase
      .from('department_devices')
      .update({ room_id: cleanRoom })
      .eq('id', device.id);
    await syncRoomDeviceLink(device.id, cleanRoom, device.status || 'in_servizio');
    if (onRefresh) await onRefresh();
  }

  async function handleQuickStatusChange(device, newStatus) {
    if (!canEdit) return;
    await supabase
      .from('department_devices')
      .update({ status: newStatus, active: newStatus !== 'dismesso' })
      .eq('id', device.id);
    await syncRoomDeviceLink(device.id, device.room_id, newStatus);
    if (onRefresh) await onRefresh();
  }

  async function handleDelete(device) {
    if (!canEdit) return;
    if (!window.confirm(`Rimuovere "${device.name}" dall'inventario?`)) return;
    await supabase.from('room_devices').delete().eq('device_id', device.id);
    await supabase.from('department_devices').delete().eq('id', device.id);
    if (onRefresh) await onRefresh();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* KPI INVENTARIO */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(150px, 1fr))', gap: 12 }}>
        <div className="up-card" style={{ marginBottom: 0 }}>
          <div className="up-muted" style={{ fontSize: 12 }}>Totale Inventario</div>
          <div style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>{stats.total}</div>
        </div>
        <div className="up-card" style={{ marginBottom: 0 }}>
          <div className="up-muted" style={{ fontSize: 12 }}>In Servizio</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#86efac', marginTop: 4 }}>{stats.activeCount}</div>
        </div>
        <div className="up-card" style={{ marginBottom: 0 }}>
          <div className="up-muted" style={{ fontSize: 12 }}>Collocate in Stanza</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#facc15', marginTop: 4 }}>{stats.assignedCount}</div>
        </div>
        <div className="up-card" style={{ marginBottom: 0 }}>
          <div className="up-muted" style={{ fontSize: 12 }}>In Manutenzione</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: stats.maintCount > 0 ? '#fcd34d' : '#a1a1aa', marginTop: 4 }}>
            {stats.maintCount}
          </div>
        </div>
      </div>

      {/* SCHEDA INSERIMENTO / MODIFICA APPARECCHIATURA */}
      {canEdit && (
        <div className="up-card" style={{ marginBottom: 0 }}>
          <h3 style={{ marginTop: 0 }}>
            {editId ? 'Modifica Apparecchiatura / Arredo' : 'Metti in Servizio Apparecchiatura o Arredo'}
          </h3>
          <p className="up-muted" style={{ fontSize: 13, marginTop: 0 }}>
            Registra PC, colonne endoscopiche, ecografi, arco a C (brillanza), fonti luce, lettini, sedie, tavoli o armadi con il rispettivo Codice Aziendale e assegnali alla stanza.
          </p>

          {/* Scelta rapida categoria */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
            {ASSET_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`day-pill ${category === cat ? 'active' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          <form onSubmit={handleSave} className="up-form">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
              <label className="up-label">
                Codice Aziendale / Inventario
                <input
                  className="up-input"
                  placeholder="es. INV-2026-0142"
                  value={assetCode}
                  onChange={(e) => setAssetCode(e.target.value)}
                />
              </label>

              <label className="up-label">
                Descrizione Apparecchiatura / Arredo *
                <input
                  className="up-input"
                  placeholder="es. Colonna Endoscopica HD / Ecografo / Arco a C Brillanza / Lettino visita"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
              <label className="up-label">
                Tipologia / Categoria
                <select
                  className="up-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {ASSET_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </label>

              <label className="up-label">
                Stanza / Ambulatorio in servizio
                <select
                  className="up-select"
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                >
                  <option value="">— Magazzino / Non assegnata —</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </label>

              <label className="up-label">
                Stato Operativo
                <select
                  className="up-select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {STATUS_OPTIONS.map((st) => (
                    <option key={st.id} value={st.id}>{st.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="up-label">
              Note tecniche / Marca / Modello / Matricola (opzionale)
              <input
                className="up-input"
                placeholder="es. Marca, modello, numero di serie o note di manutenzione"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>

            {err && <div className="up-alert error">{err}</div>}
            {msg && <div className="up-alert success">{msg}</div>}

            <div style={{ display: 'flex', gap: 8 }}>
              {editId && (
                <button type="button" className="up-btn outline" onClick={resetForm}>
                  Annulla
                </button>
              )}
              <button type="submit" className="up-btn primary" disabled={saving}>
                {saving ? 'Salvataggio...' : editId ? 'Salva Modifiche' : 'Aggiungi all’Inventario'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ELENCO INVENTARIO CON RICERCA PER CODICE AZIENDALE */}
      <div className="up-card" style={{ marginBottom: 0 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <h3 style={{ margin: 0 }}>Inventario Dotazioni di Reparto ({filteredDevices.length})</h3>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              className="up-input"
              style={{ width: 230, padding: '7px 10px', fontSize: 13 }}
              placeholder="Cerca Codice Aziendale o nome..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />

            <select
              className="up-select"
              style={{ width: 'auto', padding: '7px 10px', fontSize: 13 }}
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
            >
              <option value="ALL">Tutte le categorie</option>
              {ASSET_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>

            <select
              className="up-select"
              style={{ width: 'auto', padding: '7px 10px', fontSize: 13 }}
              value={filterRoom}
              onChange={(e) => setFilterRoom(e.target.value)}
            >
              <option value="ALL">Tutte le stanze</option>
              <option value="UNASSIGNED">Non assegnate</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
        </div>

        {filteredDevices.length === 0 ? (
          <p className="up-muted" style={{ margin: 0 }}>
            Nessuna apparecchiatura o arredo trovato con i filtri attuali.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 780 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #2e2e36', color: '#a1a1aa', textAlign: 'left' }}>
                  <th style={{ padding: '10px 8px' }}>Codice Aziendale</th>
                  <th style={{ padding: '10px 8px' }}>Apparecchiatura / Arredo</th>
                  <th style={{ padding: '10px 8px' }}>Categoria</th>
                  <th style={{ padding: '10px 8px' }}>Stanza in Servizio</th>
                  <th style={{ padding: '10px 8px' }}>Stato</th>
                  {canEdit && <th style={{ padding: '10px 8px', textAlign: 'right' }}>Azioni</th>}
                </tr>
              </thead>
              <tbody>
                {filteredDevices.map((d) => {
                  const stObj = STATUS_OPTIONS.find((s) => s.id === (d.status || 'in_servizio')) || STATUS_OPTIONS[0];
                  return (
                    <tr key={d.id} style={{ borderBottom: '1px solid #222228' }}>
                      <td style={{ padding: '10px 8px', fontFamily: 'monospace', fontWeight: 700, color: '#facc15' }}>
                        {d.asset_code || '—'}
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        <strong style={{ color: '#f4f4f5' }}>{d.name}</strong>
                        {d.notes && (
                          <div className="up-muted" style={{ fontSize: 11 }}>{d.notes}</div>
                        )}
                      </td>
                      <td style={{ padding: '10px 8px', color: '#d4d4d8' }}>
                        {d.category || 'Altro Presidio / Apparecchiatura'}
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        {canEdit ? (
                          <select
                            className="up-select"
                            style={{ padding: '5px 8px', fontSize: 12, width: 'auto', minWidth: 165 }}
                            value={d.room_id || ''}
                            onChange={(e) => handleQuickRoomChange(d, e.target.value)}
                          >
                            <option value="">— Magazzino —</option>
                            {rooms.map((r) => (
                              <option key={r.id} value={r.id}>{r.name}</option>
                            ))}
                          </select>
                        ) : (
                          <span>{d.room_id ? roomMap[d.room_id]?.name || 'Stanza' : 'Magazzino'}</span>
                        )}
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        {canEdit ? (
                          <select
                            className="up-select"
                            style={{
                              padding: '5px 8px',
                              fontSize: 12,
                              width: 'auto',
                              background: stObj.bg,
                              color: stObj.color,
                              fontWeight: 700,
                            }}
                            value={d.status || 'in_servizio'}
                            onChange={(e) => handleQuickStatusChange(d, e.target.value)}
                          >
                            {STATUS_OPTIONS.map((st) => (
                              <option key={st.id} value={st.id} style={{ background: '#18181e', color: '#f4f4f5' }}>
                                {st.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="tag" style={{ background: stObj.bg, color: stObj.color }}>
                            {stObj.label}
                          </span>
                        )}
                      </td>
                      {canEdit && (
                        <td style={{ padding: '10px 8px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="up-btn outline"
                            style={{ padding: '4px 9px', fontSize: 12, marginRight: 6 }}
                            onClick={() => startEdit(d)}
                          >
                            Modifica
                          </button>
                          <button
                            type="button"
                            className="up-btn outline"
                            style={{ padding: '4px 9px', fontSize: 12, color: '#fca5a5' }}
                            onClick={() => handleDelete(d)}
                          >
                            Elimina
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
