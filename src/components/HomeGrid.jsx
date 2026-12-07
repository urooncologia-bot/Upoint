import React from 'react';

// Posizioni attorno al centro (slot 4 = pulsante '+' rosso)
const SURROUNDING_POSITIONS = [1, 2, 3, 4, 5, 6, 7, 8];

export default function HomeGrid({ clinics, todayCounts, onOpenClinic, onStartBooking, isAdmin, onOpenAdmin }) {
  const activeClinics = clinics.filter((c) => c.active);

  // Mappa gli ambulatori nelle 8 caselle esterne in base a grid_position
  const slots = [];
  const usedIds = new Set();

  for (let pos = 1; pos <= 8; pos++) {
    const found = activeClinics.find((c) => c.grid_position === pos && !usedIds.has(c.id));
    if (found) {
      slots.push(found);
      usedIds.add(found.id);
    } else {
      slots.push(null);
    }
  }

  // Eventuali ambulatori senza posizione libera vengono messi nei primi buchi vuoti
  activeClinics.forEach((c) => {
    if (!usedIds.has(c.id)) {
      const emptyIdx = slots.findIndex((s) => s === null);
      if (emptyIdx !== -1) {
        slots[emptyIdx] = c;
        usedIds.add(c.id);
      }
    }
  });

  // Costruisce la griglia 3x3 inserendo il '+' rosso esattamente al centro (indice 4)
  const gridCells = [
    slots[0], slots[1], slots[2],
    slots[3], 'PLUS',   slots[4],
    slots[5], slots[6], slots[7],
  ];

  return (
    <div>
      {activeClinics.length === 0 && (
        <div className="up-card" style={{ textAlign: 'center' }}>
          <p className="up-muted" style={{ marginBottom: 12 }}>
            Nessun ambulatorio ancora configurato.
          </p>
          {isAdmin && (
            <button className="up-btn primary" onClick={onOpenAdmin}>
              Configura il primo ambulatorio
            </button>
          )}
        </div>
      )}

      <div className="tris-grid">
        {gridCells.map((cell, idx) => {
          if (cell === 'PLUS') {
            return (
              <button
                key="plus-center"
                className="tris-tile plus-center"
                onClick={() => onStartBooking(null)}
                aria-label="Nuova prenotazione"
              >
                +
              </button>
            );
          }

          if (!cell) {
            return (
              <div key={`empty-${idx}`} className="tris-tile empty-slot">
                Libero
              </div>
            );
          }

          const count = todayCounts[cell.id] || 0;
          return (
            <button
              key={cell.id}
              className="tris-tile"
              style={{ backgroundColor: cell.color || '#2563eb' }}
              onClick={() => onOpenClinic(cell)}
            >
              <span>{cell.name}</span>
              <span className="tris-count">
                {count} {count === 1 ? 'visita' : 'visite'}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
