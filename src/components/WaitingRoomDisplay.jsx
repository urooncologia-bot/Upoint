import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../services/supabaseClient';
import { formatDateISO } from '../engine/scheduling';

export default function WaitingRoomDisplay({ rooms, clinics }) {
  const todayISO = formatDateISO(new Date());
  const [appointments, setAppointments] = useState([]);
  const [viewMode, setViewMode] = useState('columns'); // 'columns' | 'single'
  const [selectedRoomId, setSelectedRoomId] = useState(rooms[0]?.id || '');

  const clinicIds = useMemo(() => clinics.map((c) => c.id), [clinics]);

  useEffect(() => {
    if (!selectedRoomId && rooms.length > 0) {
      setSelectedRoomId(rooms[0].id);
    }
  }, [rooms, selectedRoomId]);

  useEffect(() => {
    loadLiveCalls();

    const channel = supabase
      .channel('waiting-room-display-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'appointments' },
        () => {
          loadLiveCalls();
        }
      )
      .subscribe();

    const interval = setInterval(loadLiveCalls, 4000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(interval);
    };
  }, [clinicIds.join(',')]);

  async function loadLiveCalls() {
    if (clinicIds.length === 0) {
      setAppointments([]);
      return;
    }

    const { data } = await supabase
      .from('appointments')
      .select('id, clinic_id, arrival_number, visit_status, called_at, appointment_time')
      .in('clinic_id', clinicIds)
      .eq('appointment_date', todayISO)
      .eq('visit_status', 'in_visit')
      .not('arrival_number', 'is', null);

    setAppointments(data || []);
  }

  const displayedRooms = useMemo(() => {
    if (viewMode === 'single') {
      return rooms.filter((r) => r.id === selectedRoomId);
    }
    return rooms;
  }, [rooms, viewMode, selectedRoomId]);

  return (
    <div>
      {/* Barra controllo anteprima CEO */}
      <div className="up-card no-print">
        <div className="patient-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0 }}>Schermo Sala d&apos;Attesa (Anteprima CEO)</h3>
            <span className="up-muted" style={{ fontSize: 12 }}>
              Aggiornamento istantaneo quando il medico preme &quot;Chiama in visita&quot;.
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`up-btn ${viewMode === 'columns' ? 'primary' : 'outline'}`}
              style={{ padding: '7px 12px', fontSize: 12 }}
              onClick={() => setViewMode('columns')}
            >
              Schermo Unico (Tutte le Stanze)
            </button>
            <button
              type="button"
              className={`up-btn ${viewMode === 'single' ? 'primary' : 'outline'}`}
              style={{ padding: '7px 12px', fontSize: 12 }}
              onClick={() => setViewMode('single')}
            >
              Tablet Singola Stanza
            </button>

            {viewMode === 'single' && (
              <select
                className="up-select"
                style={{ width: 'auto', padding: '7px 10px', fontSize: 12 }}
                value={selectedRoomId}
                onChange={(e) => setSelectedRoomId(e.target.value)}
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </div>

      {/* Tabellone ad altissimo contrasto su fondo nero assoluto */}
      <div className="waiting-display-board">
        <div className="waiting-columns-grid">
          {displayedRooms.map((room) => {
            const roomCalls = appointments
              .filter((a) => room.clinicIds.includes(a.clinic_id))
              .sort((a, b) => {
                const tA = a.called_at ? new Date(a.called_at).getTime() : 0;
                const tB = b.called_at ? new Date(b.called_at).getTime() : 0;
                return tB - tA;
              });

            const currentCall = roomCalls[0] || null;
            const previous10 = roomCalls.slice(1, 11);

            return (
              <div key={room.id} className="waiting-room-col">
                <div
                  className="waiting-room-banner"
                  style={{ backgroundColor: room.color || '#2563eb' }}
                >
                  {room.name}
                </div>

                <div className="waiting-room-number-box">
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      letterSpacing: '0.18em',
                      textTransform: 'uppercase',
                      color: '#9ca3af',
                      marginBottom: 8,
                    }}
                  >
                    NUMERO IN VISITA
                  </span>
                  <div className="waiting-room-number">
                    {currentCall ? currentCall.arrival_number : '—'}
                  </div>
                </div>

                <div className="waiting-room-history">
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: '0.12em',
                      textTransform: 'uppercase',
                      color: '#71717a',
                      marginBottom: 6,
                    }}
                  >
                    Ultimi numeri chiamati
                  </div>
                  {previous10.length === 0 ? (
                    <span style={{ fontSize: 14, color: '#52525b' }}>Nessuno precedente</span>
                  ) : (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'center',
                        gap: 10,
                        flexWrap: 'wrap',
                        fontSize: 18,
                        fontWeight: 800,
                        color: '#d4d4d8',
                      }}
                    >
                      {previous10.map((p) => (
                        <span key={p.id}>{p.arrival_number}</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
