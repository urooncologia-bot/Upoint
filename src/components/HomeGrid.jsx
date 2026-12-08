import React from 'react';

export default function HomeGrid({
  rooms,
  isAdmin,
  onOpenRoom,
  onOpenAdmin,
}) {
  return (
    <div>
      {rooms.length === 0 ? (
        <div className="up-card" style={{ textAlign: 'center', padding: '32px 20px' }}>
          <p className="up-muted" style={{ marginBottom: 14 }}>
            Nessuna stanza o prestazione attiva al momento.
          </p>
          {isAdmin && (
            <button type="button" className="up-btn primary" onClick={onOpenAdmin}>
              Configura Stanze e Prestazioni
            </button>
          )}
        </div>
      ) : (
        <div className="tris-grid">
          {rooms.map((room) => {
            const hasWaiting = room.arrivedCount > 0;
            const subtitle = room.clinics.map((c) => c.name).join(' • ');

            return (
              <button
                key={room.id}
                type="button"
                className={`tris-tile ${hasWaiting ? 'is-pulsing' : ''}`}
                style={{ '--room-color': room.color || '#2563eb' }}
                onClick={() => onOpenRoom(room)}
              >
                <span className="tris-top-split">
                  <span className="tris-split-room" />
                </span>

                <span className="tris-body">
                  <span className="tris-name">{room.name}</span>
                  <span className="tris-room">{subtitle || 'Ambulatorio'}</span>
                  {hasWaiting && (
                    <span className="tris-waiting-pill">
                      ● {room.arrivedCount}{' '}
                      {room.arrivedCount === 1 ? 'paziente in attesa' : 'pazienti in attesa'}
                    </span>
                  )}
                </span>

                <span className="tris-badge-wrap">
                  <span className="tris-count">{room.todayCount}</span>
                  <span className="tris-count-label">oggi</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
