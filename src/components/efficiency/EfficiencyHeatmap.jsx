import React, { useState } from 'react';

const LEVEL_STYLES = {
  empty: {
    bg: '#141418',
    border: '#232329',
    text: '#52525b',
    badge: 'Libera',
  },
  cold: {
    bg: 'rgba(14, 165, 233, 0.16)',
    border: 'rgba(14, 165, 233, 0.45)',
    text: '#7dd3fc',
    badge: 'Fascia fredda (<50%)',
  },
  balanced: {
    bg: 'rgba(34, 197, 94, 0.18)',
    border: 'rgba(34, 197, 94, 0.45)',
    text: '#86efac',
    badge: 'Ottimale (50–80%)',
  },
  high: {
    bg: 'rgba(245, 158, 11, 0.22)',
    border: 'rgba(245, 158, 11, 0.55)',
    text: '#fcd34d',
    badge: 'Alta pressione (81–95%)',
  },
  peak: {
    bg: 'rgba(239, 68, 68, 0.26)',
    border: 'rgba(239, 68, 68, 0.65)',
    text: '#fca5a5',
    badge: 'Picco / Saturazione (>95%)',
  },
};

export default function EfficiencyHeatmap({ heatmap }) {
  const [selectedCell, setSelectedCell] = useState(null);

  if (!heatmap || !heatmap.rows || heatmap.rows.length === 0) {
    return (
      <div className="up-card" style={{ textAlign: 'center', padding: 28 }}>
        <p className="up-muted" style={{ margin: 0 }}>
          Nessuna stanza fisica censita in questo reparto. Configura le stanze nella sezione Gestione per visualizzare la mappa termica.
        </p>
      </div>
    );
  }

  const { columns, rows } = heatmap;

  return (
    <div className="up-card">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <h3 style={{ margin: 0 }}>Mappa Termica Occupazione Fisica Stanze</h3>
          <p className="up-muted" style={{ fontSize: 13, margin: '4px 0 0' }}>
            Clicca su una cella per vedere quali prestazioni occupano la stanza in quella fascia oraria.
          </p>
        </div>

        {/* Legenda scala cromatica */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
          <span style={{ padding: '4px 8px', borderRadius: 6, background: LEVEL_STYLES.cold.bg, border: `1px solid ${LEVEL_STYLES.cold.border}`, color: LEVEL_STYLES.cold.text }}>
            &lt;50% Fredda
          </span>
          <span style={{ padding: '4px 8px', borderRadius: 6, background: LEVEL_STYLES.balanced.bg, border: `1px solid ${LEVEL_STYLES.balanced.border}`, color: LEVEL_STYLES.balanced.text }}>
            50–80% Ottimale
          </span>
          <span style={{ padding: '4px 8px', borderRadius: 6, background: LEVEL_STYLES.high.bg, border: `1px solid ${LEVEL_STYLES.high.border}`, color: LEVEL_STYLES.high.text }}>
            81–95% Alta
          </span>
          <span style={{ padding: '4px 8px', borderRadius: 6, background: LEVEL_STYLES.peak.bg, border: `1px solid ${LEVEL_STYLES.peak.border}`, color: LEVEL_STYLES.peak.text }}>
            &gt;95% Picco
          </span>
        </div>
      </div>

      {/* Griglia scrollabile orizzontalmente */}
      <div style={{ overflowX: 'auto', paddingBottom: 6 }}>
        <table
          style={{
            width: '100%',
            borderCollapse: 'separate',
            borderSpacing: 4,
            minWidth: 880,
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
                  fontWeight: 600,
                  minWidth: 160,
                }}
              >
                Stanza / Ambulatorio
              </th>
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={{
                    textAlign: 'center',
                    padding: '6px 4px',
                    fontSize: 11,
                    color: '#a1a1aa',
                    fontWeight: 600,
                    minWidth: 58,
                  }}
                >
                  <div style={{ color: '#f4f4f5', fontSize: 12 }}>{col.dayShort}</div>
                  <div style={{ fontSize: 10, opacity: 0.75 }}>{col.bandId}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ room, cells }) => (
              <tr key={room.id}>
                <td
                  style={{
                    padding: '8px 10px',
                    background: '#18181c',
                    borderRadius: 8,
                    borderLeft: `4px solid ${room.color || '#3b82f6'}`,
                    fontSize: 13,
                    fontWeight: 600,
                    color: '#f4f4f5',
                  }}
                >
                  <div>{room.name}</div>
                  {room.description && (
                    <div className="up-muted" style={{ fontSize: 11, fontWeight: 400 }}>
                      {room.description}
                    </div>
                  )}
                </td>

                {cells.map((cell) => {
                  const st = LEVEL_STYLES[cell.level] || LEVEL_STYLES.empty;
                  const isSelected =
                    selectedCell?.roomId === room.id && selectedCell?.key === cell.key;

                  return (
                    <td key={cell.key} style={{ padding: 0 }}>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedCell({
                            roomId: room.id,
                            roomName: room.name,
                            ...cell,
                          })
                        }
                        title={
                          cell.active
                            ? `${room.name} • ${cell.dayFull} ${cell.bandLabel}: ${cell.occupancyPct}% (${cell.clinicNames.join(', ')})`
                            : `${room.name} • ${cell.dayFull} ${cell.bandLabel}: Nessuna attività programmata`
                        }
                        style={{
                          width: '100%',
                          height: 46,
                          borderRadius: 8,
                          background: st.bg,
                          border: isSelected
                            ? '2px solid #facc15'
                            : `1px solid ${st.border}`,
                          color: st.text,
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          transition: 'transform 0.1s ease',
                        }}
                      >
                        {cell.active ? `${cell.occupancyPct}%` : '—'}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Dettaglio cella selezionata */}
      {selectedCell && (
        <div
          style={{
            marginTop: 14,
            padding: '12px 14px',
            borderRadius: 10,
            background: '#18181c',
            border: '1px solid #2e2e36',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#f4f4f5' }}>
              {selectedCell.roomName} — {selectedCell.dayFull} ({selectedCell.bandLabel} {selectedCell.bandRange})
            </div>
            {selectedCell.active ? (
              <div style={{ fontSize: 13, color: '#d4d4d8', marginTop: 4 }}>
                Prestazioni attive: <strong>{selectedCell.clinicNames.join(', ')}</strong> •{' '}
                Occupazione: <strong>{selectedCell.occupancyPct}%</strong> ({selectedCell.booked} prenotati su {selectedCell.capacity} slot)
              </div>
            ) : (
              <div className="up-muted" style={{ fontSize: 13, marginTop: 4 }}>
                Stanza completamente libera in questa fascia oraria (disponibile per riallocazioni).
              </div>
            )}
          </div>
          <button
            type="button"
            className="up-btn outline"
            style={{ padding: '5px 10px', fontSize: 12 }}
            onClick={() => setSelectedCell(null)}
          >
            Chiudi dettaglio
          </button>
        </div>
      )}
    </div>
  );
}
