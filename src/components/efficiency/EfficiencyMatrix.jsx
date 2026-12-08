import React, { useState } from 'react';
import { supabase } from '../../services/supabaseClient';

const REQ_STATES = {
  inutile: {
    label: 'Inutile',
    next: 'utile',
    bg: '#18181c',
    border: '#27272a',
    color: '#71717a',
  },
  utile: {
    label: 'Utile',
    next: 'indispensabile',
    bg: 'rgba(245, 158, 11, 0.18)',
    border: 'rgba(245, 158, 11, 0.55)',
    color: '#fcd34d',
  },
  indispensabile: {
    label: 'Indispensabile',
    next: 'inutile',
    bg: 'rgba(239, 68, 68, 0.22)',
    border: 'rgba(239, 68, 68, 0.65)',
    color: '#fca5a5',
  },
};

export default function EfficiencyMatrix({
  departmentId,
  rooms = [],
  clinics = [],
  devices = [],
  roomDevices = [],
  matrix = [],
  canEdit = false,
  onRefresh,
}) {
  const [newDeviceName, setNewDeviceName] = useState('');
  const [newDeviceHighTech, setNewDeviceHighTech] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const activeDevices = devices.filter((d) => d.active !== false);
  const activeClinics = clinics
    .filter((c) => c.active)
    .sort((a, b) => (a.grid_position || 999) - (b.grid_position || 999));

  // Mappa dotazione stanze: roomId -> Set(deviceId)
  const roomDevMap = {};
  roomDevices.forEach((rd) => {
    if (!roomDevMap[rd.room_id]) roomDevMap[rd.room_id] = new Set();
    roomDevMap[rd.room_id].add(rd.device_id);
  });

  // Mappa requisiti matrice: `${clinicId}_${deviceId}` -> 'inutile' | 'utile' | 'indispensabile'
  const reqMap = {};
  matrix.forEach((m) => {
    reqMap[`${m.clinic_id}_${m.device_id}`] = m.requirement;
  });

  async function handleAddDevice(e) {
    e.preventDefault();
    if (!canEdit || !departmentId) return;
    const cleanName = newDeviceName.trim();
    if (!cleanName) return;

    setSaving(true);
    setStatusMsg('');
    const { error } = await supabase.from('department_devices').insert({
      department_id: departmentId,
      name: cleanName,
      category: newDeviceHighTech ? 'High-Tech' : 'Standard',
      is_high_tech: newDeviceHighTech,
      active: true,
    });

    setSaving(false);
    if (error) {
      setStatusMsg('Errore durante il salvataggio del presidio.');
      return;
    }
    setNewDeviceName('');
    setNewDeviceHighTech(false);
    setStatusMsg(`Presidio "${cleanName}" aggiunto.`);
    if (onRefresh) await onRefresh();
  }

  async function handleDeleteDevice(device) {
    if (!canEdit) return;
    if (!window.confirm(`Rimuovere il presidio "${device.name}" dall'inventario del reparto?`)) {
      return;
    }
    await supabase.from('department_devices').delete().eq('id', device.id);
    if (onRefresh) await onRefresh();
  }

  async function handleToggleRoomDevice(roomId, deviceId) {
    if (!canEdit) return;
    const hasDevice = roomDevMap[roomId]?.has(deviceId);

    if (hasDevice) {
      await supabase
        .from('room_devices')
        .delete()
        .eq('room_id', roomId)
        .eq('device_id', deviceId);
    } else {
      await supabase.from('room_devices').insert({
        room_id: roomId,
        device_id: deviceId,
      });
    }
    if (onRefresh) await onRefresh();
  }

  async function handleCycleRequirement(clinicId, deviceId) {
    if (!canEdit) return;
    const current = reqMap[`${clinicId}_${deviceId}`] || 'inutile';
    const nextState = REQ_STATES[current]?.next || 'utile';

    if (nextState === 'inutile') {
      await supabase
        .from('clinic_device_requirements')
        .delete()
        .eq('clinic_id', clinicId)
        .eq('device_id', deviceId);
    } else {
      await supabase.from('clinic_device_requirements').upsert(
        {
          clinic_id: clinicId,
          device_id: deviceId,
          requirement: nextState,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'clinic_id,device_id' }
      );
    }

    if (onRefresh) await onRefresh();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* SEZIONE 1: INVENTARIO PRESIDI E DOTAZIONE DELLE STANZE */}
      <div className="up-card">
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
          <div>
            <h3 style={{ margin: 0 }}>1. Inventario Presidi / Device & Dotazione Stanze</h3>
            <p className="up-muted" style={{ fontSize: 13, margin: '4px 0 0' }}>
              {canEdit
                ? 'Censisci le strumentazioni del reparto e seleziona in quali stanze sono fisicamente installate.'
                : 'Vista in sola lettura della dotazione tecnologica presente nelle stanze del reparto.'}
            </p>
          </div>
          {!canEdit && (
            <span className="tag" style={{ background: 'rgba(148, 163, 184, 0.16)', color: '#cbd5e1' }}>
              Sola lettura (Direzione)
            </span>
          )}
        </div>

        {/* Form aggiunta presidio (solo Medico Master) */}
        {canEdit && (
          <form
            onSubmit={handleAddDevice}
            style={{
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
              alignItems: 'center',
              padding: 12,
              background: '#18181c',
              borderRadius: 12,
              border: '1px solid #27272a',
              marginBottom: 14,
            }}
          >
            <input
              className="up-input"
              style={{ flex: 2, minWidth: 220 }}
              placeholder="Nuovo presidio (es. Colonna endoscopica, Ecografo, Lettino visita...)"
              value={newDeviceName}
              onChange={(e) => setNewDeviceName(e.target.value)}
              required
            />
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 13,
                color: '#e4e4e7',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={newDeviceHighTech}
                onChange={(e) => setNewDeviceHighTech(e.target.checked)}
              />
              Asset High-Tech (alta complessità)
            </label>
            <button type="submit" className="up-btn primary" disabled={saving}>
              {saving ? 'Salvataggio...' : '+ Aggiungi Presidio'}
            </button>
          </form>
        )}

        {statusMsg && (
          <div className="up-alert success" style={{ marginBottom: 12 }}>
            {statusMsg}
          </div>
        )}

        {/* Elenco presidi censiti */}
        {activeDevices.length === 0 ? (
          <p className="up-muted" style={{ fontSize: 13, margin: 0 }}>
            Nessun presidio censito per questo reparto.
          </p>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
            {activeDevices.map((dev) => (
              <div
                key={dev.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 10px',
                  borderRadius: 999,
                  background: '#18181c',
                  border: dev.is_high_tech
                    ? '1px solid rgba(250, 204, 21, 0.45)'
                    : '1px solid #27272a',
                  fontSize: 13,
                }}
              >
                <span style={{ fontWeight: 600, color: '#f4f4f5' }}>{dev.name}</span>
                {dev.is_high_tech && (
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '2px 6px',
                      borderRadius: 999,
                      background: 'rgba(250, 204, 21, 0.16)',
                      color: '#facc15',
                    }}
                  >
                    HIGH-TECH
                  </span>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => handleDeleteDevice(dev)}
                    title="Elimina presidio"
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#f87171',
                      cursor: 'pointer',
                      fontSize: 14,
                      fontWeight: 700,
                      padding: '0 2px',
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Dotazione fisica per ciascuna stanza */}
        {rooms.length > 0 && activeDevices.length > 0 && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: 10,
            }}
          >
            {rooms.map((room) => {
              const presentSet = roomDevMap[room.id] || new Set();
              return (
                <div
                  key={room.id}
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    background: '#18181c',
                    border: '1px solid #27272a',
                    borderLeft: `4px solid ${room.color || '#3b82f6'}`,
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>
                    {room.name}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {activeDevices.map((dev) => {
                      const checked = presentSet.has(dev.id);
                      return (
                        <label
                          key={dev.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            fontSize: 13,
                            color: checked ? '#f4f4f5' : '#71717a',
                            cursor: canEdit ? 'pointer' : 'default',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!canEdit}
                            onChange={() => handleToggleRoomDevice(room.id, dev.id)}
                          />
                          <span>{dev.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SEZIONE 2: MATRICE INCROCIATA PRESTAZIONE x PRESIDI */}
      <div className="up-card">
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
          <div>
            <h3 style={{ margin: 0 }}>2. Matrice Prestazione × Presidi/Device</h3>
            <p className="up-muted" style={{ fontSize: 13, margin: '4px 0 0' }}>
              {canEdit
                ? 'Clicca su una cella per alternare tra Inutile (default), Utile e Indispensabile.'
                : 'Requisiti tecnici configurati dal Referente di Reparto.'}
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, fontSize: 12 }}>
            <span style={{ padding: '4px 10px', borderRadius: 6, background: REQ_STATES.inutile.bg, border: `1px solid ${REQ_STATES.inutile.border}`, color: REQ_STATES.inutile.color }}>
              Inutile (default)
            </span>
            <span style={{ padding: '4px 10px', borderRadius: 6, background: REQ_STATES.utile.bg, border: `1px solid ${REQ_STATES.utile.border}`, color: REQ_STATES.utile.color }}>
              Utile
            </span>
            <span style={{ padding: '4px 10px', borderRadius: 6, background: REQ_STATES.indispensabile.bg, border: `1px solid ${REQ_STATES.indispensabile.border}`, color: REQ_STATES.indispensabile.color }}>
              Indispensabile
            </span>
          </div>
        </div>

        {activeClinics.length === 0 || activeDevices.length === 0 ? (
          <p className="up-muted" style={{ fontSize: 13, margin: 0 }}>
            Assicurati di avere almeno una prestazione attiva e un presidio censito per compilare la matrice.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'separate',
                borderSpacing: 6,
                minWidth: 680,
              }}
            >
              <thead>
                <tr>
                  <th
                    style={{
                      textAlign: 'left',
                      padding: '8px 10px',
                      fontSize: 12,
                      color: '#a1a1aa',
                      minWidth: 200,
                    }}
                  >
                    Prestazione / Stanza attuale
                  </th>
                  {activeDevices.map((dev) => (
                    <th
                      key={dev.id}
                      style={{
                        textAlign: 'center',
                        padding: '8px 6px',
                        fontSize: 12,
                        color: '#f4f4f5',
                        minWidth: 125,
                      }}
                    >
                      <div>{dev.name}</div>
                      {dev.is_high_tech && (
                        <div style={{ fontSize: 10, color: '#facc15', fontWeight: 600 }}>
                          High-Tech
                        </div>
                      )}
                    </th>
                  ))}
                  <th
                    style={{
                      textAlign: 'center',
                      padding: '8px 6px',
                      fontSize: 12,
                      color: '#a1a1aa',
                      minWidth: 130,
                    }}
                  >
                    Verifica Stanza
                  </th>
                </tr>
              </thead>
              <tbody>
                {activeClinics.map((clinic) => {
                  const roomObj = rooms.find((r) => r.id === clinic.room_id);
                  const presentSet = roomObj ? roomDevMap[roomObj.id] || new Set() : new Set();

                  let missingIndispensable = 0;
                  let missingUseful = 0;

                  activeDevices.forEach((dev) => {
                    const req = reqMap[`${clinic.id}_${dev.id}`] || 'inutile';
                    if (roomObj && req === 'indispensabile' && !presentSet.has(dev.id)) {
                      missingIndispensable += 1;
                    } else if (roomObj && req === 'utile' && !presentSet.has(dev.id)) {
                      missingUseful += 1;
                    }
                  });

                  return (
                    <tr key={clinic.id}>
                      <td
                        style={{
                          padding: '8px 10px',
                          background: '#18181c',
                          borderRadius: 8,
                          borderLeft: `4px solid ${clinic.color || '#2563eb'}`,
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 13, color: '#f4f4f5' }}>
                          {clinic.name}
                        </div>
                        <div className="up-muted" style={{ fontSize: 11 }}>
                          {roomObj ? roomObj.name : 'Nessuna stanza fissa'}
                        </div>
                      </td>

                      {activeDevices.map((dev) => {
                        const stateKey = reqMap[`${clinic.id}_${dev.id}`] || 'inutile';
                        const st = REQ_STATES[stateKey] || REQ_STATES.inutile;

                        return (
                          <td key={dev.id} style={{ padding: 0 }}>
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() => handleCycleRequirement(clinic.id, dev.id)}
                              style={{
                                width: '100%',
                                height: 42,
                                borderRadius: 8,
                                background: st.bg,
                                border: `1px solid ${st.border}`,
                                color: st.color,
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: canEdit ? 'pointer' : 'default',
                              }}
                            >
                              {st.label}
                            </button>
                          </td>
                        );
                      })}

                      <td style={{ textAlign: 'center' }}>
                        {!roomObj ? (
                          <span className="up-muted" style={{ fontSize: 11 }}>
                            Non assegnata
                          </span>
                        ) : missingIndispensable > 0 ? (
                          <span className="tag extra">
                            ! Manca indispensabile
                          </span>
                        ) : missingUseful > 0 ? (
                          <span className="tag warn">
                            Avviso: manca utile
                          </span>
                        ) : (
                          <span className="tag done">✓ Compatibile</span>
                        )}
                      </td>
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
