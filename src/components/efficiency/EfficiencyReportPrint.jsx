import React from 'react';

function fmtDateIT(iso) {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export default function EfficiencyReportPrint({
  isOpen,
  onClose,
  departmentName = 'Reparto',
  startDate,
  endDate,
  analytics,
  isSimulated = false,
}) {
  if (!isOpen || !analytics) return null;

  const { kpis, clinicMetrics = [], heatmap, alerts = [] } = analytics;
  const generatedAt = new Date().toLocaleString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Sintesi occupazione media per singola stanza dalla heatmap
  const roomSummaries = (heatmap?.rows || []).map(({ room, cells }) => {
    const activeCells = cells.filter((c) => c.active);
    const totalBooked = activeCells.reduce((acc, c) => acc + c.booked, 0);
    const totalCap = activeCells.reduce((acc, c) => acc + c.capacity, 0);
    const avgOcc = totalCap > 0 ? Math.round((totalBooked / totalCap) * 100) : 0;
    const coldBands = activeCells.filter((c) => c.occupancyPct < 50).length;
    const peakBands = activeCells.filter((c) => c.occupancyPct > 95).length;

    return {
      roomName: room.name,
      avgOcc,
      activeBands: activeCells.length,
      coldBands,
      peakBands,
    };
  });

  return (
    <div
      className="efficiency-report-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(0, 0, 0, 0.85)',
        overflowY: 'auto',
        padding: '24px 16px',
      }}
    >
      {/* Barra azioni a schermo (nascosta in fase di stampa) */}
      <div
        className="no-print"
        style={{
          maxWidth: 920,
          margin: '0 auto 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          background: '#18181c',
          padding: '12px 16px',
          borderRadius: 12,
          border: '1px solid #2e2e36',
        }}
      >
        <div style={{ color: '#f4f4f5', fontSize: 14 }}>
          <strong>Anteprima Report Direzione</strong> — Pronto per stampa o salvataggio PDF
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className="up-btn primary"
            onClick={() => window.print()}
          >
            Stampa / Salva PDF
          </button>
          <button
            type="button"
            className="up-btn outline"
            onClick={onClose}
          >
            Chiudi
          </button>
        </div>
      </div>

      {/* Foglio bianco esecutivo impaginato per Direzione Sanitaria / Amministrazione */}
      <div
        className="efficiency-print-sheet"
        style={{
          maxWidth: 920,
          margin: '0 auto',
          background: '#ffffff',
          color: '#111827',
          borderRadius: 12,
          padding: '32px 36px',
          boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        {/* Intestazione Documento */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            borderBottom: '2px solid #111827',
            paddingBottom: 16,
            marginBottom: 20,
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#4b5563' }}>
              UPoint • Controllo di Gestione ed Efficientamento Ambulatoriale
            </div>
            <h1 style={{ margin: '4px 0', fontSize: 22, fontWeight: 800, color: '#111827' }}>
              Report Direzione — {departmentName}
            </h1>
            <div style={{ fontSize: 13, color: '#374151' }}>
              Periodo analizzato: <strong>{fmtDateIT(startDate)}</strong> – <strong>{fmtDateIT(endDate)}</strong>
              {isSimulated && (
                <span
                  style={{
                    marginLeft: 10,
                    padding: '2px 8px',
                    borderRadius: 4,
                    background: '#fef3c7',
                    color: '#92400e',
                    fontWeight: 700,
                    fontSize: 11,
                  }}
                >
                  SCENARIO SIMULATO WHAT-IF
                </span>
              )}
            </div>
          </div>

          <div style={{ textAlign: 'right', fontSize: 12, color: '#4b5563' }}>
            <div>Generato il: {generatedAt}</div>
            <div style={{ marginTop: 4, fontWeight: 600, color: '#111827' }}>
              Dati aggregati anonimi (GDPR Compliant)
            </div>
          </div>
        </div>

        {/* 1. KPI Sintetici */}
        <h2 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 10px', textTransform: 'uppercase', letterSpacing: '0.04em', color: '#1f2937' }}>
          1. Indicatori Sintetici di Reparto
        </h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 12,
            marginBottom: 24,
          }}
        >
          <div style={{ padding: 12, borderRadius: 8, border: '1px solid #d1d5db', background: '#f9fafb' }}>
            <div style={{ fontSize: 11, color: '#4b5563', fontWeight: 600 }}>Saturazione Media Globale</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#111827', marginTop: 4 }}>
              {kpis.globalSaturationPct}%
            </div>
          </div>

          <div style={{ padding: 12, borderRadius: 8, border: '1px solid #d1d5db', background: '#f9fafb' }}>
            <div style={{ fontSize: 11, color: '#4b5563', fontWeight: 600 }}>Prestazione più Critica</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#b91c1c', marginTop: 4 }}>
              {kpis.mostCritical ? kpis.mostCritical.clinic.name : '—'}
            </div>
            <div style={{ fontSize: 11, color: '#4b5563' }}>
              {kpis.mostCritical ? `Saturazione ${kpis.mostCritical.saturationPct}%` : ''}
            </div>
          </div>

          <div style={{ padding: 12, borderRadius: 8, border: '1px solid #d1d5db', background: '#f9fafb' }}>
            <div style={{ fontSize: 11, color: '#4b5563', fontWeight: 600 }}>Indice Overbooking</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#111827', marginTop: 4 }}>
              {kpis.globalOverbookingPct}%
            </div>
            <div style={{ fontSize: 11, color: '#4b5563' }}>
              {kpis.globalOverbookingSessions} sedute oltre capienza
            </div>
          </div>

          <div style={{ padding: 12, borderRadius: 8, border: '1px solid #d1d5db', background: '#f9fafb' }}>
            <div style={{ fontSize: 11, color: '#4b5563', fontWeight: 600 }}>Lead Time Interno Medio</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#111827', marginTop: 4 }}>
              {kpis.globalAvgLeadTimeDays} gg
            </div>
          </div>
        </div>

        {/* 2. Dettaglio Prestazioni */}
        <h2 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 10px', textTransform: 'uppercase', letterSpacing: '0.04em', color: '#1f2937' }}>
          2. Analisi Saturazione, Overbooking e Tempi di Attesa per Prestazione
        </h2>
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: 12,
            marginBottom: 24,
          }}
        >
          <thead>
            <tr style={{ background: '#f3f4f6', borderBottom: '2px solid #9ca3af' }}>
              <th style={{ textAlign: 'left', padding: '8px 10px' }}>Prestazione / Percorso</th>
              <th style={{ textAlign: 'left', padding: '8px 10px' }}>Stanza</th>
              <th style={{ textAlign: 'right', padding: '8px 10px' }}>Prenotati / Capienza</th>
              <th style={{ textAlign: 'right', padding: '8px 10px' }}>Saturazione</th>
              <th style={{ textAlign: 'right', padding: '8px 10px' }}>Overbooking</th>
              <th style={{ textAlign: 'right', padding: '8px 10px' }}>Lead Time</th>
              <th style={{ textAlign: 'right', padding: '8px 10px' }}>Anticipi Forzati</th>
            </tr>
          </thead>
          <tbody>
            {clinicMetrics.map((m) => (
              <tr key={m.clinic.id} style={{ borderBottom: '1px solid #e5e7eb' }}>
                <td style={{ padding: '8px 10px', fontWeight: 700 }}>{m.clinic.name}</td>
                <td style={{ padding: '8px 10px', color: '#4b5563' }}>{m.room?.name || '—'}</td>
                <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                  {m.bookedCount} / {m.theoreticalCapacity}
                </td>
                <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>
                  {m.saturationPct}%
                </td>
                <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                  {m.overbookingSessions} ({m.overbookingPct}%)
                </td>
                <td style={{ padding: '8px 10px', textAlign: 'right' }}>{m.avgLeadTimeDays} gg</td>
                <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                  {m.forcedCount} ({m.forcedAdvancePct}%)
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* 3. Sintesi Occupazione Stanze */}
        {roomSummaries.length > 0 && (
          <>
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 10px', textTransform: 'uppercase', letterSpacing: '0.04em', color: '#1f2937' }}>
              3. Sintesi Utilizzo Fisico delle Stanze
            </h2>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 12,
                marginBottom: 24,
              }}
            >
              <thead>
                <tr style={{ background: '#f3f4f6', borderBottom: '2px solid #9ca3af' }}>
                  <th style={{ textAlign: 'left', padding: '8px 10px' }}>Stanza</th>
                  <th style={{ textAlign: 'right', padding: '8px 10px' }}>Occupazione Media</th>
                  <th style={{ textAlign: 'right', padding: '8px 10px' }}>Fasce Attive</th>
                  <th style={{ textAlign: 'right', padding: '8px 10px' }}>Fasce Fredde (&lt;50%)</th>
                  <th style={{ textAlign: 'right', padding: '8px 10px' }}>Fasce Picco (&gt;95%)</th>
                </tr>
              </thead>
              <tbody>
                {roomSummaries.map((rs) => (
                  <tr key={rs.roomName} style={{ borderBottom: '1px solid #e5e7eb' }}>
                    <td style={{ padding: '8px 10px', fontWeight: 700 }}>{rs.roomName}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>{rs.avgOcc}%</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{rs.activeBands}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{rs.coldBands}</td>
                    <td style={{ padding: '8px 10px', textAlign: 'right' }}>{rs.peakBands}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {/* 4. Alert e Suggerimenti di Efficientamento */}
        <h2 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 10px', textTransform: 'uppercase', letterSpacing: '0.04em', color: '#1f2937' }}>
          4. Alert Asset e Suggerimenti di Ribilanciamento
        </h2>
        {alerts.length === 0 ? (
          <p style={{ fontSize: 13, color: '#374151', margin: 0 }}>
            Nessuna criticità tecnologica o spreco di asset rilevato nella configurazione attuale.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {alerts.map((al) => (
              <div
                key={al.id}
                style={{
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: '1px solid #d1d5db',
                  background: '#f9fafb',
                  fontSize: 12,
                }}
              >
                <strong>[{al.type}] {al.title}:</strong> {al.detail}
              </div>
            ))}
          </div>
        )}

        {/* Piè di pagina */}
        <div
          style={{
            marginTop: 28,
            paddingTop: 12,
            borderTop: '1px solid #d1d5db',
            fontSize: 11,
            color: '#6b7280',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>UPoint • Sistema di Pianificazione ed Efficientamento Clinico</span>
          <span>Documento privo di dati identificativi di pazienti o operatori</span>
        </div>
      </div>
    </div>
  );
}
