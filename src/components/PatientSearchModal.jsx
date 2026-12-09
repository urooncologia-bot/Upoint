import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabaseClient';
import { formatDateISO, formatDateIT } from '../engine/scheduling';
import RescheduleModal from './RescheduleModal';

export default function PatientSearchModal({
  clinics = [],
  onClose,
  onOpenClinicAtDate,
  onBookFollowUp,
  onDataChanged,
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [rescheduleAppt, setRescheduleAppt] = useState(null);

  const todayISO = formatDateISO(new Date());
  const activeClinics = clinics.filter((c) => c.active);
  const clinicIds = clinics.map((c) => c.id);

  useEffect(() => {
    const clean = query.trim();
    if (clean.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }

    const timer = setTimeout(() => {
      runSearch(clean);
    }, 260);

    return () => clearTimeout(timer);
  }, [query, clinicIds.length]);

  async function runSearch(searchTerm) {
    if (!clinicIds || clinicIds.length === 0) {
      setResults([]);
      return;
    }
    setLoading(true);

    const safeTerm = searchTerm.replace(/[%_,]/g, ' ').trim();
    const tokens = safeTerm.split(/\s+/).filter(Boolean);

    let req = supabase
      .from('appointments')
      .select('*, clinics(id, name, color, room_id, rooms(id, name, color))')
      .in('clinic_id', clinicIds)
      .order('appointment_date', { ascending: false })
      .order('appointment_time', { ascending: true })
      .limit(50);

    if (tokens.length === 1) {
      const t = tokens[0];
      req = req.or(`patient_last_name.ilike.%${t}%,patient_first_name.ilike.%${t}%`);
    } else if (tokens.length >= 2) {
      const t1 = tokens[0];
      const t2 = tokens.slice(1).join(' ');
      req = req.or(
        `and(patient_last_name.ilike.%${t1}%,patient_first_name.ilike.%${t2}%),and(patient_last_name.ilike.%${t2}%,patient_first_name.ilike.%${t1}%)`
      );
    }

    const { data } = await req;
    setResults(data || []);
    setLoading(false);
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 85,
        background: 'rgba(0, 0, 0, 0.78)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '28px 16px',
        overflowY: 'auto',
      }}
      onClick={onClose}
    >
      {rescheduleAppt && (
        <div onClick={(e) => e.stopPropagation()}>
          <RescheduleModal
            appointment={rescheduleAppt}
            clinics={activeClinics}
            onClose={() => setRescheduleAppt(null)}
            onRescheduled={() => {
              if (query.trim().length >= 2) runSearch(query.trim());
              if (onDataChanged) onDataChanged();
            }}
          />
        </div>
      )}

      <div
        className="up-card"
        style={{
          width: '100%',
          maxWidth: 680,
          margin: 0,
          border: '1px solid rgba(250, 204, 21, 0.45)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.85)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="patient-header" style={{ marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0 }}>Cerca Paziente</h3>
            <span className="up-muted" style={{ fontSize: 12 }}>
              Digita almeno 2 lettere di cognome o nome per visualizzare tutte le visite passate e future.
            </span>
          </div>
          <button
            type="button"
            className="up-btn outline"
            style={{ padding: '6px 12px', fontSize: 13 }}
            onClick={onClose}
          >
            Chiudi
          </button>
        </div>

        <input
          type="text"
          className="up-input"
          placeholder="Es. Rossi Mario oppure Gaggero..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
          style={{ fontSize: 15, padding: '12px 14px', marginBottom: 14 }}
        />

        {loading && (
          <p className="up-muted" style={{ textAlign: 'center', fontSize: 13 }}>
            Ricerca nell&apos;archivio del reparto...
          </p>
        )}

        {!loading && query.trim().length >= 2 && results.length === 0 && (
          <div
            style={{
              padding: 18,
              borderRadius: 12,
              background: '#18181e',
              textAlign: 'center',
            }}
          >
            <p className="up-muted" style={{ margin: 0 }}>
              Nessun appuntamento trovato per &quot;{query.trim()}&quot;.
            </p>
          </div>
        )}

        {!loading && results.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '62vh', overflowY: 'auto' }}>
            <div className="up-muted" style={{ fontSize: 12 }}>
              {results.length} {results.length === 1 ? 'appuntamento trovato' : 'appuntamenti trovati'}:
            </div>

            {results.map((appt) => {
              const isPast = appt.appointment_date < todayISO;
              const isToday = appt.appointment_date === todayISO;
              const clinicObj = appt.clinics || clinics.find((c) => c.id === appt.clinic_id);
              const activityColor = clinicObj?.color || '#ea580c';
              const activityName = clinicObj?.name || 'Prestazione';
              const roomName = clinicObj?.rooms?.name || '';

              return (
                <div
                  key={appt.id}
                  className="patient-row"
                  style={{
                    marginBottom: 0,
                    opacity: isPast ? 0.78 : 1,
                    borderLeft: `4px solid ${isToday ? '#facc15' : activityColor}`,
                  }}
                >
                  <div className="patient-header">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong>
                          {appt.patient_last_name} {appt.patient_first_name}
                        </strong>
                        <span
                          className="clinic-color-pill"
                          style={{ backgroundColor: activityColor }}
                        >
                          {activityName}
                        </span>
                        {isToday && <span className="tag warn">OGGI</span>}
                        {isPast && <span className="tag">Passata</span>}
                        {appt.is_extra_slot && <span className="tag extra">EXTRA</span>}
                      </div>

                      <div className="up-muted" style={{ fontSize: 13, marginTop: 4 }}>
                        <strong>{formatDateIT(appt.appointment_date)}</strong> alle{' '}
                        <strong>{String(appt.appointment_time || '').slice(0, 5)}</strong>
                        {roomName ? ` • ${roomName}` : ''}
                        {appt.patient_dob ? ` • Nato il ${formatDateIT(appt.patient_dob)}` : ''}
                        {appt.patient_phone ? ` • Tel. ${appt.patient_phone}` : ''}
                      </div>

                      {appt.notes && (
                        <div className="up-muted" style={{ fontSize: 12, marginTop: 2 }}>
                          Note: {appt.notes}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {clinicObj && (
                      <button
                        type="button"
                        className="up-btn outline"
                        style={{ padding: '6px 10px', fontSize: 12 }}
                        onClick={() => {
                          onClose();
                          onOpenClinicAtDate(clinicObj, appt.appointment_date);
                        }}
                      >
                        Apri stanza
                      </button>
                    )}

                    <button
                      type="button"
                      className="followup-pill-btn"
                      style={{
                        borderColor: 'rgba(96, 165, 250, 0.65)',
                        color: '#93c5fd',
                      }}
                      onClick={() => setRescheduleAppt(appt)}
                    >
                      ⇄ Sposta
                    </button>

                    <button
                      type="button"
                      className="followup-pill-btn"
                      onClick={() => {
                        onClose();
                        onBookFollowUp(appt);
                      }}
                    >
                      ↻ Prenota controllo
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
