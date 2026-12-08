import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../services/supabaseClient';
import { formatDateISO, formatDateIT } from '../engine/scheduling';

export default function ReceptionView({
  clinics,
  onOpenWalkIn,
  onRefreshData,
}) {
  const todayISO = formatDateISO(new Date());
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [assigningId, setAssigningId] = useState(null);
  const [numberInput, setNumberInput] = useState('');
  const [saving, setSaving] = useState(false);

  const clinicIds = useMemo(() => clinics.map((c) => c.id), [clinics]);

  useEffect(() => {
    loadTodayPatients();

    const channel = supabase
      .channel('reception-live-today')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'appointments' },
        () => {
          loadTodayPatients(false);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [clinicIds.join(',')]);

  async function loadTodayPatients(showLoader = true) {
    if (clinicIds.length === 0) {
      setAppointments([]);
      setLoading(false);
      return;
    }
    if (showLoader) setLoading(true);

    const { data } = await supabase
      .from('appointments')
      .select('*, clinics(id, name, color, rooms(name, color))')
      .in('clinic_id', clinicIds)
      .eq('appointment_date', todayISO);

    setAppointments(data || []);
    setLoading(false);
  }

  // Calcola il primo numero progressivo libero della giornata
  const nextSuggestedNumber = useMemo(() => {
    const used = appointments
      .map((a) => Number(a.arrival_number))
      .filter((n) => !Number.isNaN(n) && n > 0);
    if (used.length === 0) return 1;
    return Math.max(...used) + 1;
  }, [appointments]);

  // Elenco in ordine alfabetico escludendo chi è già stato chiamato in visita (in_visit)
  const visibleAlphabeticalList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return appointments
      .filter((a) => a.visit_status !== 'in_visit')
      .filter((a) => {
        if (!q) return true;
        const full = `${a.patient_last_name} ${a.patient_first_name}`.toLowerCase();
        return full.includes(q);
      })
      .sort((a, b) => {
        const lastCmp = (a.patient_last_name || '').localeCompare(
          b.patient_last_name || '',
          'it',
          { sensitivity: 'base' }
        );
        if (lastCmp !== 0) return lastCmp;
        return (a.patient_first_name || '').localeCompare(
          b.patient_first_name || '',
          'it',
          { sensitivity: 'base' }
        );
      });
  }, [appointments, search]);

  function startAssign(appt) {
    setAssigningId(appt.id);
    setNumberInput(String(appt.arrival_number || nextSuggestedNumber));
  }

  async function confirmArrival(appt) {
    const parsedNum = parseInt(numberInput, 10);
    if (Number.isNaN(parsedNum) || parsedNum <= 0) return;

    setSaving(true);
    await supabase
      .from('appointments')
      .update({
        arrival_number: parsedNum,
        visit_status: 'arrived',
      })
      .eq('id', appt.id);

    setAppointments((prev) =>
      prev.map((a) =>
        a.id === appt.id
          ? { ...a, arrival_number: parsedNum, visit_status: 'arrived' }
          : a
      )
    );
    setAssigningId(null);
    setSaving(false);
    if (onRefreshData) onRefreshData();
  }

  async function cancelArrival(appt) {
    setSaving(true);
    await supabase
      .from('appointments')
      .update({
        arrival_number: null,
        visit_status: 'expected',
      })
      .eq('id', appt.id);

    setAppointments((prev) =>
      prev.map((a) =>
        a.id === appt.id
          ? { ...a, arrival_number: null, visit_status: 'expected' }
          : a
      )
    );
    setAssigningId(null);
    setSaving(false);
    if (onRefreshData) onRefreshData();
  }

  const arrivedCount = visibleAlphabeticalList.filter(
    (a) => a.visit_status === 'arrived'
  ).length;

  return (
    <div>
      <div className="up-card" style={{ borderTop: '4px solid #facc15' }}>
        <div className="patient-header" style={{ marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>Accettazione — {formatDateIT(todayISO)}</h3>
            <span className="up-muted">
              {visibleAlphabeticalList.length} da chiamare ({arrivedCount} già in sala d&apos;attesa)
            </span>
          </div>

          <button
            type="button"
            className="up-btn primary"
            style={{ padding: '8px 12px', fontSize: 13 }}
            onClick={onOpenWalkIn}
          >
            + Paziente Estemporaneo
          </button>
        </div>

        <input
          type="search"
          className="up-input"
          placeholder="Cerca cognome o nome in ordine alfabetico..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {loading && (
        <p className="up-muted" style={{ textAlign: 'center' }}>
          Caricamento elenco alfabetico...
        </p>
      )}

      {!loading && visibleAlphabeticalList.length === 0 && (
        <div className="up-card" style={{ textAlign: 'center' }}>
          <p className="up-muted">
            Nessun paziente in attesa da accettare per oggi.
          </p>
        </div>
      )}

      {!loading &&
        visibleAlphabeticalList.map((appt) => {
          const isArrived = appt.visit_status === 'arrived';
          const isAssigning = assigningId === appt.id;
          const roomName = appt.clinics?.rooms?.name || 'Ambulatorio';
          const activityName = appt.clinics?.name || 'Prestazione';
          const activityColor = appt.clinics?.color || '#ea580c';

          return (
            <div
              key={appt.id}
              className={`patient-row ${isArrived ? 'is-arrived' : ''}`}
            >
              <div className="patient-header">
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    {isArrived && appt.arrival_number && (
                      <span className="arrival-number-badge">N° {appt.arrival_number}</span>
                    )}
                    <strong style={{ fontSize: 15 }}>
                      {appt.patient_last_name} {appt.patient_first_name}
                    </strong>
                    <span
                      className="clinic-color-pill"
                      style={{ backgroundColor: activityColor }}
                    >
                      {activityName}
                    </span>
                  </div>

                  <div className="up-muted" style={{ fontSize: 12, marginTop: 4 }}>
                    Destinazione: <strong style={{ color: '#f4f4f5' }}>{roomName}</strong> • Ore{' '}
                    {appt.appointment_time.slice(0, 5)}
                    {appt.missing_impegnativa ? ' • ⚠ Manca impegnativa' : ''}
                  </div>
                </div>

                {!isAssigning && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    {!isArrived ? (
                      <button
                        type="button"
                        className="up-btn primary"
                        style={{ padding: '8px 12px', fontSize: 13 }}
                        onClick={() => startAssign(appt)}
                      >
                        Assegna N°
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="up-btn outline"
                        style={{
                          padding: '7px 11px',
                          fontSize: 12,
                          borderColor: '#facc15',
                          color: '#fde047',
                        }}
                        onClick={() => startAssign(appt)}
                      >
                        Modifica N°
                      </button>
                    )}
                  </div>
                )}
              </div>

              {isAssigning && (
                <div
                  style={{
                    borderTop: '1px solid rgba(255,255,255,0.08)',
                    paddingTop: 10,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <span className="up-muted" style={{ fontSize: 13 }}>
                    Numero turno:
                  </span>
                  <input
                    type="number"
                    min="1"
                    className="up-input"
                    style={{ width: 90, fontWeight: 800, textAlign: 'center' }}
                    value={numberInput}
                    onChange={(e) => setNumberInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="up-btn success"
                    style={{ padding: '9px 16px', fontSize: 13 }}
                    disabled={saving}
                    onClick={() => confirmArrival(appt)}
                  >
                    OK
                  </button>
                  {isArrived && (
                    <button
                      type="button"
                      className="up-btn danger"
                      style={{ padding: '9px 12px', fontSize: 13 }}
                      disabled={saving}
                      onClick={() => cancelArrival(appt)}
                    >
                      Annulla arrivo
                    </button>
                  )}
                  <button
                    type="button"
                    className="up-btn outline"
                    style={{ padding: '9px 12px', fontSize: 13 }}
                    onClick={() => setAssigningId(null)}
                  >
                    Chiudi
                  </button>
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
}
