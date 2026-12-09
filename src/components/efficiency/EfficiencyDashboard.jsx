import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../../services/supabaseClient';
import { formatDateISO } from '../../engine/scheduling';
import { computeEfficiencyAnalytics } from '../../engine/efficiencyEngine';
import EfficiencyHeatmap from './EfficiencyHeatmap';
import EfficiencyMatrix from './EfficiencyMatrix';
import EfficiencyWhatIf from './EfficiencyWhatIf';
import EfficiencyReportPrint from './EfficiencyReportPrint';
import EfficiencyEquipmentInventory from './EfficiencyEquipmentInventory';
import EfficiencyDoctorsPanel from './EfficiencyDoctorsPanel';

function shiftDaysISO(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return formatDateISO(d);
}

export default function EfficiencyDashboard({
  profile,
  departmentId,
  departmentName = 'Reparto',
  clinics = [],
  onRefreshClinics,
}) {
  const isCEO = profile?.role === 'CEO' || profile?.role === 'Admin';
  const isPrimario = Boolean(profile?.can_efficiency);
  const isAuthorized = isCEO || isPrimario;

  const [isMobileScreen, setIsMobileScreen] = useState(
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  // Filtri temporali ('7d' | '30d' | '60d' | 'custom')
  const [preset, setPreset] = useState('30d');
  const [startDate, setStartDate] = useState(() => shiftDaysISO(-30));
  const [endDate, setEndDate] = useState(() => shiftDaysISO(0));

  // Sotto-schede plancia:
  // Primario -> 'overview' | 'doctors' | 'heatmap'
  // CEO -> 'overview' | 'doctors' | 'heatmap' | 'matrix' | 'inventory'
  const [subTab, setSubTab] = useState('overview');

  // Dati caricati dal database
  const [rooms, setRooms] = useState([]);
  const [closures, setClosures] = useState([]);
  const [devices, setDevices] = useState([]);
  const [roomDevices, setRoomDevices] = useState([]);
  const [matrix, setMatrix] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [clinicalRows, setClinicalRows] = useState([]);
  const [profilesById, setProfilesById] = useState({});
  const [loading, setLoading] = useState(false);

  // Stato Simulatore What-If (solo CEO)
  const [simulatedOverrides, setSimulatedOverrides] = useState({});

  // Stato modale stampa Report
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    function handleResize() {
      setIsMobileScreen(window.innerWidth < 768);
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!isCEO && (subTab === 'matrix' || subTab === 'inventory')) {
      setSubTab('overview');
    }
  }, [isCEO, subTab]);

  useEffect(() => {
    if (preset === '7d') {
      setStartDate(shiftDaysISO(-7));
      setEndDate(shiftDaysISO(0));
    } else if (preset === '30d') {
      setStartDate(shiftDaysISO(-30));
      setEndDate(shiftDaysISO(0));
    } else if (preset === '60d') {
      setStartDate(shiftDaysISO(-60));
      setEndDate(shiftDaysISO(0));
    }
  }, [preset]);

  useEffect(() => {
    setSimulatedOverrides({});
  }, [departmentId]);

  useEffect(() => {
    if (isAuthorized && departmentId && startDate && endDate) {
      loadEfficiencyData();
    }
  }, [isAuthorized, departmentId, clinics, startDate, endDate]);

  async function loadEfficiencyData() {
    if (!departmentId) return;
    setLoading(true);

    const clinicIds = clinics.map((c) => c.id);

    const [
      { data: roomsData },
      { data: devicesData },
      { data: closuresData },
      { data: apptsData },
      { data: clinicalApptsData },
      { data: profilesData },
    ] = await Promise.all([
      supabase
        .from('rooms')
        .select('*')
        .eq('department_id', departmentId)
        .order('name', { ascending: true }),
      supabase
        .from('department_devices')
        .select('*')
        .eq('department_id', departmentId)
        .order('name', { ascending: true }),
      clinicIds.length > 0
        ? supabase
            .from('clinic_closures')
            .select('clinic_id, closure_date')
            .in('clinic_id', clinicIds)
            .gte('closure_date', startDate)
            .lte('closure_date', endDate)
        : Promise.resolve({ data: [] }),
      clinicIds.length > 0
        ? supabase.rpc('get_efficiency_appointments', {
            p_clinic_ids: clinicIds,
            p_start_date: startDate,
            p_end_date: endDate,
          })
        : Promise.resolve({ data: [] }),
      clinicIds.length > 0
        ? supabase
            .from('appointments')
            .select(
              'id, clinic_id, appointment_date, visit_status, visit_outcome, is_extra_slot, called_by, called_at, completed_at'
            )
            .in('clinic_id', clinicIds)
            .gte('appointment_date', startDate)
            .lte('appointment_date', endDate)
        : Promise.resolve({ data: [] }),
      supabase.from('profiles').select('id, full_name, role'),
    ]);

    const loadedRooms = roomsData || [];
    const loadedDevices = devicesData || [];
    setRooms(loadedRooms);
    setDevices(loadedDevices);
    setClosures(closuresData || []);
    setAppointments(apptsData || []);
    setClinicalRows(clinicalApptsData || []);

    const pMap = {};
    (profilesData || []).forEach((p) => {
      pMap[p.id] = p;
    });
    setProfilesById(pMap);

    const roomIds = loadedRooms.map((r) => r.id);
    const [{ data: rdData }, { data: matData }] = await Promise.all([
      roomIds.length > 0
        ? supabase.from('room_devices').select('room_id, device_id').in('room_id', roomIds)
        : Promise.resolve({ data: [] }),
      clinicIds.length > 0
        ? supabase
            .from('clinic_device_requirements')
            .select('clinic_id, device_id, requirement')
            .in('clinic_id', clinicIds)
        : Promise.resolve({ data: [] }),
    ]);

    const mergedMap = new Map();
    (rdData || []).forEach((item) => mergedMap.set(`${item.room_id}_${item.device_id}`, item));
    loadedDevices.forEach((dev) => {
      if (dev.room_id && (dev.status || 'in_servizio') === 'in_servizio') {
        mergedMap.set(`${dev.room_id}_${dev.id}`, { room_id: dev.room_id, device_id: dev.id });
      }
    });

    setRoomDevices(Array.from(mergedMap.values()));
    setMatrix(matData || []);
    setLoading(false);
  }

  const analytics = useMemo(
    () =>
      computeEfficiencyAnalytics({
        clinics,
        rooms,
        appointments,
        closures,
        devices,
        roomDevices,
        matrix,
        startDate,
        endDate,
        simulatedOverrides: isCEO ? simulatedOverrides : {},
      }),
    [
      clinics,
      rooms,
      appointments,
      closures,
      devices,
      roomDevices,
      matrix,
      startDate,
      endDate,
      simulatedOverrides,
      isCEO,
    ]
  );

  if (!isAuthorized) {
    return (
      <div className="up-card" style={{ textAlign: 'center', padding: 32 }}>
        <h3 style={{ marginTop: 0 }}>Accesso non autorizzato</h3>
        <p className="up-muted" style={{ margin: 0 }}>
          La sezione Efficientamento è riservata ai Primari abilitati e al CEO.
        </p>
      </div>
    );
  }

  const { kpis, clinicMetrics, heatmap, alerts } = analytics;
  const isSimulated = isCEO && Object.keys(simulatedOverrides).length > 0;
  const effectiveTab = !isCEO && (subTab === 'matrix' || subTab === 'inventory') ? 'overview' : subTab;

  if (isMobileScreen) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="up-card" style={{ borderColor: 'rgba(250, 204, 21, 0.45)' }}>
          <h3 style={{ margin: '0 0 6px' }}>Efficientamento — {departmentName}</h3>
          <p className="up-muted" style={{ fontSize: 14, lineHeight: 1.5, margin: 0 }}>
            La plancia completa è ottimizzata per Tablet e PC.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="up-card" style={{ marginBottom: 0 }}>
            <div className="up-muted" style={{ fontSize: 12 }}>Saturazione Media</div>
            <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>
              {kpis.globalSaturationPct}%
            </div>
          </div>

          <div className="up-card" style={{ marginBottom: 0 }}>
            <div className="up-muted" style={{ fontSize: 12 }}>Indice Overbooking</div>
            <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>
              {kpis.globalOverbookingPct}%
            </div>
          </div>

          <div className="up-card" style={{ marginBottom: 0 }}>
            <div className="up-muted" style={{ fontSize: 12 }}>Lead Time Medio</div>
            <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>
              {kpis.globalAvgLeadTimeDays} gg
            </div>
          </div>

          <div className="up-card" style={{ marginBottom: 0 }}>
            <div className="up-muted" style={{ fontSize: 12 }}>Prestazione Critica</div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#fca5a5', marginTop: 6 }}>
              {kpis.mostCritical ? kpis.mostCritical.clinic.name : '—'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* INTESTAZIONE PLANCIA & FILTRI TEMPORALI */}
      <div className="up-card" style={{ marginBottom: 0 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>
                {isCEO
                  ? `Efficientamento & Dotazioni — ${departmentName}`
                  : `Efficientamento — ${departmentName}`}
              </h2>
              <span
                className="tag"
                style={{
                  background: 'rgba(250, 204, 21, 0.16)',
                  color: '#facc15',
                }}
              >
                {isCEO ? 'CEO • Accesso Completo' : 'Primario • Saturazione, Medici & Stanze'}
              </span>
            </div>
            <p className="up-muted" style={{ fontSize: 13, margin: '4px 0 0' }}>
              {isCEO
                ? 'Saturazione ambulatori, produttività medici, tempi medi di refertazione, mappa termica stanze, What-If e dotazioni.'
                : 'Analisi di saturazione ambulatori, produttività medici, tempi medi di visita/refertazione e occupazione stanze.'}
            </p>
          </div>

          <button
            type="button"
            className="up-btn primary"
            onClick={() => setReportOpen(true)}
          >
            Esporta Report Stampa
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            paddingTop: 12,
            borderTop: '1px solid #27272a',
          }}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {[
              { id: '7d', label: 'Ultimi 7 giorni' },
              { id: '30d', label: 'Ultimi 30 giorni' },
              { id: '60d', label: 'Ultimi 60 giorni' },
              { id: 'custom', label: 'Personalizzato' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                className={`up-btn ${preset === item.id ? 'primary' : 'outline'}`}
                style={{ padding: '6px 12px', fontSize: 13 }}
                onClick={() => setPreset(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <span className="up-muted">Dal</span>
            <input
              type="date"
              className="up-input"
              style={{ width: 'auto', padding: '6px 10px', fontSize: 13 }}
              value={startDate}
              onChange={(e) => {
                setPreset('custom');
                setStartDate(e.target.value);
              }}
            />
            <span className="up-muted">al</span>
            <input
              type="date"
              className="up-input"
              style={{ width: 'auto', padding: '6px 10px', fontSize: 13 }}
              value={endDate}
              onChange={(e) => {
                setPreset('custom');
                setEndDate(e.target.value);
              }}
            />
          </div>
        </div>
      </div>

      {/* 4 KPI SINTETICI */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(180px, 1fr))',
          gap: 12,
        }}
      >
        <div className="up-card" style={{ marginBottom: 0 }}>
          <div className="up-muted" style={{ fontSize: 12 }}>Saturazione Media Globale</div>
          <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6, color: '#f4f4f5' }}>
            {loading ? '...' : `${kpis.globalSaturationPct}%`}
          </div>
          <div className="up-muted" style={{ fontSize: 12, marginTop: 2 }}>
            Slot prenotati vs capienza programmata
          </div>
        </div>

        <div className="up-card" style={{ marginBottom: 0 }}>
          <div className="up-muted" style={{ fontSize: 12 }}>Prestazione più Critica</div>
          <div
            style={{
              fontSize: 17,
              fontWeight: 800,
              marginTop: 8,
              color:
                kpis.mostCritical && kpis.mostCritical.saturationPct > 95
                  ? '#fca5a5'
                  : '#facc15',
            }}
          >
            {loading ? '...' : kpis.mostCritical ? kpis.mostCritical.clinic.name : '—'}
          </div>
          <div className="up-muted" style={{ fontSize: 12, marginTop: 4 }}>
            {kpis.mostCritical
              ? `Saturazione ${kpis.mostCritical.saturationPct}% • ${kpis.mostCritical.overbookingSessions} overbooking`
              : 'Nessun dato'}
          </div>
        </div>

        <div className="up-card" style={{ marginBottom: 0 }}>
          <div className="up-muted" style={{ fontSize: 12 }}>Indice Complessivo Overbooking</div>
          <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6, color: '#f4f4f5' }}>
            {loading ? '...' : `${kpis.globalOverbookingPct}%`}
          </div>
          <div className="up-muted" style={{ fontSize: 12, marginTop: 2 }}>
            {kpis.globalOverbookingSessions} sedute oltre capienza standard
          </div>
        </div>

        <div className="up-card" style={{ marginBottom: 0 }}>
          <div className="up-muted" style={{ fontSize: 12 }}>Tempo Medio Attesa (Lead Time)</div>
          <div style={{ fontSize: 28, fontWeight: 800, marginTop: 6, color: '#f4f4f5' }}>
            {loading ? '...' : `${kpis.globalAvgLeadTimeDays} gg`}
          </div>
          <div className="up-muted" style={{ fontSize: 12, marginTop: 2 }}>
            Dall&apos;inserimento alla data visita
          </div>
        </div>
      </div>

      {/* SIMULATORE WHAT-IF (SOLO CEO) */}
      {isCEO && (
        <EfficiencyWhatIf
          clinics={clinics}
          rooms={rooms}
          devices={devices}
          roomDevices={roomDevices}
          matrix={matrix}
          simulatedOverrides={simulatedOverrides}
          onChangeOverrides={setSimulatedOverrides}
          onApplied={async () => {
            if (onRefreshClinics) await onRefreshClinics();
            await loadEfficiencyData();
          }}
          canEdit={isCEO}
        />
      )}

      {/* NAVIGAZIONE SEZIONI OPERATIVE */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`up-btn ${effectiveTab === 'overview' ? 'primary' : 'outline'}`}
          onClick={() => setSubTab('overview')}
        >
          1. Saturazione, Overbooking & Alert ({alerts.length})
        </button>

        <button
          type="button"
          className={`up-btn ${effectiveTab === 'doctors' ? 'primary' : 'outline'}`}
          onClick={() => setSubTab('doctors')}
        >
          2. Produttività Medici & Tempi
        </button>

        <button
          type="button"
          className={`up-btn ${effectiveTab === 'heatmap' ? 'primary' : 'outline'}`}
          onClick={() => setSubTab('heatmap')}
        >
          3. Mappa Termica Stanze
        </button>

        {isCEO && (
          <button
            type="button"
            className={`up-btn ${effectiveTab === 'matrix' ? 'primary' : 'outline'}`}
            onClick={() => setSubTab('matrix')}
          >
            4. Matrice Prestazioni × Presidi/Device
          </button>
        )}

        {isCEO && (
          <button
            type="button"
            className={`up-btn ${effectiveTab === 'inventory' ? 'primary' : 'outline'}`}
            onClick={() => setSubTab('inventory')}
          >
            5. Inventario Apparecchiature & Arredi ({devices.length})
          </button>
        )}
      </div>

      {/* VISTA 1: SATURAZIONE & ALERT (VISIBILE A CEO E PRIMARI) */}
      {effectiveTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {alerts.length > 0 && (
            <div className="up-card" style={{ marginBottom: 0 }}>
              <h3 style={{ margin: '0 0 10px' }}>
                Alert & Segnalazioni Operatività ({alerts.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {alerts.map((al) => {
                  const isErr = al.severity === 'error';
                  const isWarn = al.severity === 'warning';
                  return (
                    <div
                      key={al.id}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 10,
                        background: isErr
                          ? 'rgba(239, 68, 68, 0.14)'
                          : isWarn
                          ? 'rgba(245, 158, 11, 0.14)'
                          : 'rgba(14, 165, 233, 0.14)',
                        border: isErr
                          ? '1px solid rgba(239, 68, 68, 0.5)'
                          : isWarn
                          ? '1px solid rgba(245, 158, 11, 0.5)'
                          : '1px solid rgba(14, 165, 233, 0.45)',
                        fontSize: 13,
                      }}
                    >
                      <div
                        style={{
                          fontWeight: 700,
                          color: isErr ? '#fca5a5' : isWarn ? '#fcd34d' : '#7dd3fc',
                        }}
                      >
                        [{al.type}] {al.title}
                      </div>
                      <div style={{ color: '#e4e4e7', marginTop: 2 }}>{al.detail}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="up-card" style={{ marginBottom: 0 }}>
            <h3 style={{ margin: '0 0 4px' }}>Dettaglio per Singola Prestazione / Percorso Interno</h3>
            <p className="up-muted" style={{ fontSize: 13, margin: '0 0 14px' }}>
              Saturazione rispetto alla capienza programmata, frequenza di overbooking, tempo di attesa reale e tasso di anticipo forzato.
            </p>

            {clinicMetrics.length === 0 ? (
              <p className="up-muted" style={{ margin: 0 }}>
                Nessuna prestazione attiva nel reparto selezionato.
              </p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: 13,
                    minWidth: 760,
                  }}
                >
                  <thead>
                    <tr style={{ borderBottom: '1px solid #2e2e36', color: '#a1a1aa', textAlign: 'left' }}>
                      <th style={{ padding: '10px 8px' }}>Prestazione / Percorso</th>
                      <th style={{ padding: '10px 8px' }}>Stanza</th>
                      <th style={{ padding: '10px 8px', textAlign: 'right' }}>Prenotati / Capienza</th>
                      <th style={{ padding: '10px 8px', textAlign: 'center' }}>% Saturazione</th>
                      <th style={{ padding: '10px 8px', textAlign: 'right' }}>Freq. Overbooking</th>
                      <th style={{ padding: '10px 8px', textAlign: 'right' }}>Lead Time Medio</th>
                      <th style={{ padding: '10px 8px', textAlign: 'right' }}>Anticipo Forzato</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clinicMetrics.map((m) => (
                      <tr key={m.clinic.id} style={{ borderBottom: '1px solid #222228' }}>
                        <td style={{ padding: '10px 8px', fontWeight: 700, color: '#f4f4f5' }}>
                          {m.clinic.name}
                        </td>
                        <td style={{ padding: '10px 8px', color: '#a1a1aa' }}>
                          {m.room ? m.room.name : 'Non assegnata'}
                        </td>
                        <td style={{ padding: '10px 8px', textAlign: 'right', color: '#d4d4d8' }}>
                          {m.bookedCount} / {m.theoreticalCapacity}
                        </td>
                        <td style={{ padding: '10px 8px', textAlign: 'center' }}>
                          {m.status === 'critical' ? (
                            <span className="tag extra">{m.saturationPct}% • Critico</span>
                          ) : m.status === 'under' ? (
                            <span
                              className="tag"
                              style={{ background: 'rgba(14, 165, 233, 0.16)', color: '#7dd3fc' }}
                            >
                              {m.saturationPct}% • Sotto-utilizzato
                            </span>
                          ) : (
                            <span className="tag done">{m.saturationPct}% • Ottimale</span>
                          )}
                        </td>
                        <td style={{ padding: '10px 8px', textAlign: 'right' }}>
                          <strong>{m.overbookingSessions}</strong>/{m.totalSessions} sedute ({m.overbookingPct}%)
                        </td>
                        <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: 600 }}>
                          {m.avgLeadTimeDays} gg
                        </td>
                        <td style={{ padding: '10px 8px', textAlign: 'right' }}>
                          <strong>{m.forcedCount}</strong> ({m.forcedAdvancePct}%)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VISTA 2: PRODUTTIVITA' MEDICI & TEMPI MEDI REFERTAZIONE */}
      {effectiveTab === 'doctors' && (
        <EfficiencyDoctorsPanel
          clinicalRows={clinicalRows}
          profilesById={profilesById}
          clinics={clinics}
        />
      )}

      {/* VISTA 3: MAPPA TERMICA STANZE (VISIBILE A CEO E PRIMARI) */}
      {effectiveTab === 'heatmap' && <EfficiencyHeatmap heatmap={heatmap} />}

      {/* VISTA 4: MATRICE PRESTAZIONI x PRESIDI (SOLO CEO) */}
      {isCEO && effectiveTab === 'matrix' && (
        <EfficiencyMatrix
          departmentId={departmentId}
          rooms={rooms}
          clinics={clinics}
          devices={devices}
          roomDevices={roomDevices}
          matrix={matrix}
          canEdit={isCEO}
          onRefresh={loadEfficiencyData}
        />
      )}

      {/* VISTA 5: INVENTARIO APPARECCHIATURE & ARREDI (SOLO CEO) */}
      {isCEO && effectiveTab === 'inventory' && (
        <EfficiencyEquipmentInventory
          departmentId={departmentId}
          rooms={rooms}
          devices={devices}
          canEdit={isCEO}
          onRefresh={loadEfficiencyData}
        />
      )}

      {/* MODALE EXPORT REPORT */}
      <EfficiencyReportPrint
        isOpen={reportOpen}
        onClose={() => setReportOpen(false)}
        departmentName={departmentName}
        startDate={startDate}
        endDate={endDate}
        analytics={analytics}
        isSimulated={isSimulated}
      />
    </div>
  );
}
