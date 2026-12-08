import React from 'react';

export default function HomeGrid({
  clinics,
  todayCounts,
  isAdmin,
  onOpenClinic,
  onStartBooking,
  onOpenAdmin,
}) {
  const activeClinics = clinics
    .filter((c) => c.active)
    .sort((a, b) => (a.grid_position || 999) - (b.grid_position || 999));

  return (
    <div>
      <div className="mobile-only" style={{ marginBottom: 14 }}>
        <button
          type="button"
          className="up-btn primary full"
          onClick={() => onStartBooking(null)}
        >
          + Nuova Prenotazione
        </button>
      </div>

      {activeClinics.length === 0 ? (
        <div className="up-card" style={{ textAlign: 'center', padding: '32px 20px' }}>
          <p className="up-muted" style={{ marginBottom: 14 }}>
            Nessuna prestazione attiva al momento.
          </p>
          {isAdmin && (
            <button type="button" className="up-btn primary" onClick={onOpenAdmin}>
              Configura Prestazioni
            </button>
          )}
        </div>
      ) : (
        <div className="tris-grid">
          {activeClinics.map((clinic) => {
            const count = todayCounts[clinic.id] || 0;
            const roomColor = clinic.rooms?.color || clinic.color || '#2563eb';
            const activityColor = clinic.color || '#ea580c';
            const roomLabel = clinic.rooms?.name || 'Ambulatorio';

            return (
              <button
                key={clinic.id}
                type="button"
                className="tris-tile"
                style={{
                  '--room-color': roomColor,
                  '--activity-color': activityColor,
                }}
                onClick={() => onOpenClinic(clinic)}
              >
                <span className="tris-top-split">
                  <span className="tris-split-room" />
                  <span className="tris-split-activity" />
                </span>

                <span className="tris-body">
                  <span className="tris-name">{clinic.name}</span>
                  <span className="tris-room">{roomLabel}</span>
                </span>

                <span className="tris-badge-wrap">
                  <span className="tris-count">{count}</span>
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
