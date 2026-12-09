import React, { useMemo } from 'react';

export default function EfficiencyDoctorsPanel({
  clinicalRows = [],
  profilesById = {},
  clinics = [],
}) {
  const clinicMap = useMemo(() => {
    const map = {};
    (clinics || []).forEach((c) => {
      map[c.id] = c;
    });
    return map;
  }, [clinics]);

  const summary = useMemo(() => {
    const doctorMap = new Map();
    let totalCompleted = 0;
    let totalNoShow = 0;
    let globalDurationSum = 0;
    let globalDurationCount = 0;

    (clinicalRows || []).forEach((row) => {
      if (row.visit_status === 'no_show') {
        totalNoShow += 1;
      }

      const isCompleted = row.visit_status === 'completed';
      const isInVisit = row.visit_status === 'in_visit';

      if (!isCompleted && !isInVisit && !row.called_by) return;

      const docId = row.called_by || 'unassigned';
      if (!doctorMap.has(docId)) {
        const docProfile = profilesById[docId];
        doctorMap.set(docId, {
          id: docId,
          name: docProfile?.full_name || (docId === 'unassigned' ? 'Medico non registrato' : 'Dirigente Medico'),
          role: docProfile?.role || '',
          completedCount: 0,
          inProgressCount: 0,
          extraCount: 0,
          durationSumMin: 0,
          durationSamples: 0,
          slotTheoreticalSumMin: 0,
          slotTheoreticalSamples: 0,
          followUpCount: 0,
          dischargedCount: 0,
          dmtCount: 0,
          byClinic: {},
        });
      }

      const entry = doctorMap.get(docId);
      const clinicObj = clinicMap[row.clinic_id];
      const clinicName = clinicObj?.name || 'Prestazione';
      const theoreticalSlot = Number(clinicObj?.slot_duration) || 15;

      if (isInVisit) {
        entry.inProgressCount += 1;
      }

      if (isCompleted) {
        totalCompleted += 1;
        entry.completedCount += 1;
        if (row.is_extra_slot) entry.extraCount += 1;

        entry.byClinic[clinicName] = (entry.byClinic[clinicName] || 0) + 1;

        const outcome = String(row.visit_outcome || '').toLowerCase();
        if (outcome.includes('controllo')) entry.followUpCount += 1;
        else if (outcome.includes('dimesso')) entry.dischargedCount += 1;
        else if (outcome.includes('dmt') || outcome.includes('ricovero')) entry.dmtCount += 1;

        if (row.called_at && row.completed_at) {
          const diffMs =
            new Date(row.completed_at).getTime() - new Date(row.called_at).getTime();
          if (!Number.isNaN(diffMs) && diffMs >= 0) {
            const mins = Math.max(1, Math.round(diffMs / 60000));
            // Esclude eventuali visite dimenticate aperte per oltre 3 ore (180 min) dal calcolo della media
            if (mins <= 180) {
              entry.durationSumMin += mins;
              entry.durationSamples += 1;
              entry.slotTheoreticalSumMin += theoreticalSlot;
              entry.slotTheoreticalSamples += 1;

              globalDurationSum += mins;
              globalDurationCount += 1;
            }
          }
        }
      }
    });

    const doctorsList = Array.from(doctorMap.values())
      .map((d) => {
        const avgDurationMin =
          d.durationSamples > 0
            ? Math.round((d.durationSumMin / d.durationSamples) * 10) / 10
            : null;
        const avgTheoreticalMin =
          d.slotTheoreticalSamples > 0
            ? Math.round((d.slotTheoreticalSumMin / d.slotTheoreticalSamples) * 10) / 10
            : null;
        const deltaMin =
          avgDurationMin !== null && avgTheoreticalMin !== null
            ? Math.round((avgDurationMin - avgTheoreticalMin) * 10) / 10
            : null;

        const clinicBreakdown = Object.entries(d.byClinic)
          .sort((a, b) => b[1] - a[1])
          .map(([name, count]) => `${name} (${count})`)
          .join(', ');

        return {
          ...d,
          avgDurationMin,
          avgTheoreticalMin,
          deltaMin,
          clinicBreakdown,
        };
      })
      .sort((a, b) => b.completedCount - a.completedCount);

    const globalAvgDurationMin =
      globalDurationCount > 0
        ? Math.round((globalDurationSum / globalDurationCount) * 10) / 10
        : null;

    const totalScheduledInPeriod = (clinicalRows || []).length;
    const noShowPct =
      totalScheduledInPeriod > 0
        ? Math.round((totalNoShow / totalScheduledInPeriod) * 1000) / 10
        : 0;

    return {
      doctorsList,
      totalCompleted,
      totalNoShow,
      noShowPct,
      globalAvgDurationMin,
      globalDurationCount,
    };
  }, [clinicalRows, profilesById, clinicMap]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 3 KPI DI SINTESI CLINICA */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(180px, 1fr))',
          gap: 12,
        }}
      >
        <div className="up-card" style={{ marginBottom: 0 }}>
          <div className="up-muted" style={{ fontSize: 12 }}>
            Visite Concluse nel Periodo
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6, color: '#4ade80' }}>
            {summary.totalCompleted}
          </div>
          <div className="up-muted" style={{ fontSize: 12, marginTop: 2 }}>
            Chiuse con esito registrato in stanza
          </div>
        </div>

        <div className="up-card" style={{ marginBottom: 0 }}>
          <div className="up-muted" style={{ fontSize: 12 }}>
            Tempo Medio Visita + Refertazione
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6, color: '#facc15' }}>
            {summary.globalAvgDurationMin !== null
              ? `${summary.globalAvgDurationMin} min`
              : '—'}
          </div>
          <div className="up-muted" style={{ fontSize: 12, marginTop: 2 }}>
            {summary.globalDurationCount > 0
              ? `Calcolato su ${summary.globalDurationCount} visite cronometrate`
              : 'Premi "Chiama in visita" e "Concludi" per rilevare i tempi'}
          </div>
        </div>

        <div className="up-card" style={{ marginBottom: 0 }}>
          <div className="up-muted" style={{ fontSize: 12 }}>
            Tasso Pazienti Assenti (No-Show)
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6, color: '#fca5a5' }}>
            {summary.noShowPct}%
          </div>
          <div className="up-muted" style={{ fontSize: 12, marginTop: 2 }}>
            {summary.totalNoShow} assenti su {clinicalRows.length} appuntamenti
          </div>
        </div>
      </div>

      {/* TABELLA PRODUTTIVITA' PER SINGOLO MEDICO */}
      <div className="up-card" style={{ marginBottom: 0 }}>
        <h3 style={{ margin: '0 0 4px' }}>
          Produttività per Medico & Tempo Medio di Refertazione
        </h3>
        <p className="up-muted" style={{ fontSize: 13, margin: '0 0 14px' }}>
          Confronto tra tempo reale di visita/refertazione (da &quot;Chiama in visita&quot; a &quot;Concludi&quot;) e durata teorica dello slot configurato.
        </p>

        {summary.doctorsList.length === 0 ? (
          <div
            style={{
              padding: 18,
              borderRadius: 12,
              background: '#18181e',
              border: '1px solid #27272a',
              fontSize: 13,
              color: '#a1a1aa',
            }}
          >
            Nessuna visita conclusa con rilevazione medico nel periodo selezionato. Quando i medici usano{' '}
            <strong style={{ color: '#f4f4f5' }}>Chiama in visita</strong> e{' '}
            <strong style={{ color: '#f4f4f5' }}>✓ Concludi</strong> nelle stanze, i volumi e i tempi medi compaiono automaticamente qui.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 13,
                minWidth: 780,
              }}
            >
              <thead>
                <tr
                  style={{
                    borderBottom: '1px solid #2e2e36',
                    color: '#a1a1aa',
                    textAlign: 'left',
                  }}
                >
                  <th style={{ padding: '10px 8px' }}>Medico</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Visite Concluse</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Tempo Medio Reale</th>
                  <th style={{ padding: '10px 8px', textAlign: 'center' }}>vs Slot Teorico</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Esiti (Ctrl / Dim / DMT)</th>
                  <th style={{ padding: '10px 8px' }}>Attività Svolte</th>
                </tr>
              </thead>
              <tbody>
                {summary.doctorsList.map((doc) => (
                  <tr key={doc.id} style={{ borderBottom: '1px solid #222228' }}>
                    <td style={{ padding: '10px 8px' }}>
                      <strong style={{ color: '#f4f4f5' }}>{doc.name}</strong>
                      {doc.role && (
                        <div className="up-muted" style={{ fontSize: 11 }}>
                          {doc.role}
                        </div>
                      )}
                    </td>

                    <td style={{ padding: '10px 8px', textAlign: 'right' }}>
                      <strong style={{ fontSize: 15, color: '#4ade80' }}>
                        {doc.completedCount}
                      </strong>
                      {doc.extraCount > 0 && (
                        <div style={{ fontSize: 11, color: '#fca5a5' }}>
                          di cui {doc.extraCount} extra
                        </div>
                      )}
                    </td>

                    <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: 700 }}>
                      {doc.avgDurationMin !== null ? `${doc.avgDurationMin} min` : '—'}
                      {doc.durationSamples > 0 && (
                        <div className="up-muted" style={{ fontSize: 11, fontWeight: 400 }}>
                          su {doc.durationSamples} visite
                        </div>
                      )}
                    </td>

                    <td style={{ padding: '10px 8px', textAlign: 'center' }}>
                      {doc.deltaMin === null ? (
                        <span className="up-muted">—</span>
                      ) : doc.deltaMin > 2 ? (
                        <span className="tag extra">
                          +{doc.deltaMin} min (slot {doc.avgTheoreticalMin}m)
                        </span>
                      ) : doc.deltaMin < -1 ? (
                        <span className="tag done">
                          {doc.deltaMin} min (slot {doc.avgTheoreticalMin}m)
                        </span>
                      ) : (
                        <span
                          className="tag"
                          style={{
                            background: 'rgba(250, 204, 21, 0.16)',
                            color: '#fde047',
                          }}
                        >
                          In linea ({doc.avgTheoreticalMin}m)
                        </span>
                      )}
                    </td>

                    <td style={{ padding: '10px 8px', textAlign: 'right', color: '#d4d4d8' }}>
                      <strong>{doc.followUpCount}</strong> Ctrl •{' '}
                      <strong>{doc.dischargedCount}</strong> Dim •{' '}
                      <strong>{doc.dmtCount}</strong> DMT
                    </td>

                    <td style={{ padding: '10px 8px', color: '#a1a1aa', fontSize: 12 }}>
                      {doc.clinicBreakdown || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
