import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabaseClient';

const PRESETS = [
  'Impegnativa mancante',
  'Esami mancanti',
  'Richiamare paziente',
  'Urgenza / Nota',
];

const ROLES_CAN_SEND = ['CEO', 'Medico Master', 'Infermiere Master', 'Infermiere'];

export default function AlertsView({ profile, onRefreshCount }) {
  const isCEO = profile?.role === 'CEO';
  const isPrimario = Boolean(profile?.can_efficiency) && !isCEO;
  const canSupervise = isCEO || isPrimario;
  const canSendAlerts = ROLES_CAN_SEND.includes(profile?.role);

  const [doctors, setDoctors] = useState([]);
  const [received, setReceived] = useState([]);
  const [supervisionList, setSupervisionList] = useState([]);
  const [sent, setSent] = useState([]);
  const [loading, setLoading] = useState(true);

  const [recipientId, setRecipientId] = useState('');
  const [alertType, setAlertType] = useState(PRESETS[0]);
  const [patientName, setPatientName] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    loadData();
  }, [profile.id]);

  async function loadData() {
    setLoading(true);

    const alertsQuery = canSupervise
      ? supabase
          .from('alerts')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(80)
      : supabase
          .from('alerts')
          .select('*')
          .or(`recipient_id.eq.${profile.id},sender_id.eq.${profile.id}`)
          .order('created_at', { ascending: false })
          .limit(40);

    const [{ data: profs }, { data: allAlerts }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, username, role, department_id')
        .eq('active', true)
        .order('full_name', { ascending: true }),
      alertsQuery,
    ]);

    const profilesList = profs || [];
    const docs = profilesList.filter((p) =>
      ['CEO', 'Medico Master', 'Medico'].includes(p.role)
    );
    setDoctors(docs);
    if (!recipientId && docs.length > 0) {
      setRecipientId(docs[0].id);
    }

    const nameMap = {};
    const deptMap = {};
    profilesList.forEach((p) => {
      nameMap[p.id] = p.full_name || p.username;
      deptMap[p.id] = p.department_id;
    });

    const enriched = (allAlerts || []).map((a) => ({
      ...a,
      senderName: nameMap[a.sender_id] || 'Collega',
      recipientName: nameMap[a.recipient_id] || 'Medico',
      recipientDeptId: deptMap[a.recipient_id] || null,
    }));

    // Ogni medico vede SOLO le segnalazioni personali indirizzate a lui
    setReceived(enriched.filter((a) => a.recipient_id === profile.id && !a.resolved));
    setSent(enriched.filter((a) => a.sender_id === profile.id).slice(0, 10));

    // Supervisione riservata solo a Primario (sul suo reparto) e CEO (globale)
    if (isCEO) {
      setSupervisionList(enriched.filter((a) => !a.resolved && a.recipient_id !== profile.id));
    } else if (isPrimario) {
      setSupervisionList(
        enriched.filter(
          (a) =>
            !a.resolved &&
            a.recipient_id !== profile.id &&
            (!profile.department_id || a.recipientDeptId === profile.department_id)
        )
      );
    } else {
      setSupervisionList([]);
    }

    setLoading(false);
  }

  async function handleSend(e) {
    e.preventDefault();
    if (!canSendAlerts) return;
    if (!recipientId) {
      setErrorMsg('Seleziona un medico destinatario.');
      return;
    }
    setSending(true);
    setFeedback('');
    setErrorMsg('');

    const { error } = await supabase.from('alerts').insert({
      sender_id: profile.id,
      recipient_id: recipientId,
      patient_name: patientName.trim() || null,
      alert_type: alertType,
      message: message.trim() || null,
    });

    setSending(false);
    if (error) {
      setErrorMsg(`Errore invio: ${error.message}`);
    } else {
      setPatientName('');
      setMessage('');
      setFeedback('Segnalazione inviata in privato al medico.');
      loadData();
      if (onRefreshCount) onRefreshCount();
    }
  }

  async function markResolved(id) {
    await supabase.from('alerts').update({ resolved: true }).eq('id', id);
    setReceived((prev) => prev.filter((a) => a.id !== id));
    setSupervisionList((prev) => prev.filter((a) => a.id !== id));
    if (onRefreshCount) onRefreshCount();
  }

  return (
    <div>
      {/* SEGNALAZIONI PERSONALI DEL MEDICO */}
      <div className="up-card">
        <h3 style={{ marginTop: 0 }}>Le tue segnalazioni ({received.length})</h3>
        {loading && <p className="up-muted">Caricamento...</p>}
        {!loading && received.length === 0 && (
          <p className="up-muted">Nessuna segnalazione personale in sospeso.</p>
        )}
        {received.map((a) => (
          <div key={a.id} className="patient-row" style={{ marginBottom: 10 }}>
            <div className="patient-header">
              <div>
                <span className="tag warn" style={{ marginBottom: 6, display: 'inline-block' }}>
                  {a.alert_type}
                </span>
                {a.patient_name && (
                  <div style={{ fontWeight: 700, marginTop: 4 }}>{a.patient_name}</div>
                )}
                {a.message && (
                  <div className="up-muted" style={{ marginTop: 2 }}>{a.message}</div>
                )}
                <div className="up-muted" style={{ fontSize: 12, marginTop: 4 }}>
                  Da: {a.senderName}
                </div>
              </div>
              <button
                type="button"
                className="up-btn primary"
                style={{ padding: '8px 12px', fontSize: 13 }}
                onClick={() => markResolved(a.id)}
              >
                ✓ Risolto
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* VISTA DI SUPERVISIONE RISERVATA A PRIMARIO E CEO */}
      {canSupervise && (
        <div className="up-card" style={{ borderColor: 'rgba(250, 204, 21, 0.35)' }}>
          <h3 style={{ marginTop: 0 }}>
            {isCEO
              ? `Supervisione Globale Segnalazioni (${supervisionList.length})`
              : `Supervisione Reparto — Segnalazioni Medici (${supervisionList.length})`}
          </h3>
          <p className="up-muted" style={{ fontSize: 13, marginBottom: 12 }}>
            Vista riservata alla direzione per monitorare eventuali criticità ricorrenti nel flusso di lavoro.
          </p>

          {supervisionList.length === 0 ? (
            <p className="up-muted">Nessuna segnalazione aperta sui medici.</p>
          ) : (
            supervisionList.map((a) => (
              <div key={a.id} className="patient-row" style={{ marginBottom: 8 }}>
                <div className="patient-header">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ color: '#fde047' }}>{a.recipientName}</strong>
                      <span className="tag warn">{a.alert_type}</span>
                    </div>
                    {a.patient_name && (
                      <div style={{ fontSize: 13, fontWeight: 600, marginTop: 4 }}>
                        Paziente: {a.patient_name}
                      </div>
                    )}
                    {a.message && (
                      <div className="up-muted" style={{ fontSize: 12, marginTop: 2 }}>
                        {a.message}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="up-btn outline"
                    style={{ padding: '6px 10px', fontSize: 12 }}
                    onClick={() => markResolved(a.id)}
                  >
                    Chiudi
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* INVIA NUOVA SEGNALAZIONE */}
      {canSendAlerts && (
        <div className="up-card">
          <h3 style={{ marginTop: 0 }}>Invia Segnalazione a un Medico</h3>
          <p className="up-muted" style={{ marginBottom: 14 }}>
            La segnalazione è privata: la vede solo il medico destinatario (oltre a Primario e CEO).
          </p>
          <form onSubmit={handleSend} className="up-form">
            <label className="up-label">
              Medico destinatario
              <select
                className="up-select"
                value={recipientId}
                onChange={(e) => setRecipientId(e.target.value)}
                required
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name || d.username} ({d.role})
                  </option>
                ))}
              </select>
            </label>

            <div>
              <span className="up-label" style={{ marginBottom: 6 }}>Motivo rapido</span>
              <div className="day-pills">
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`day-pill ${alertType === p ? 'active' : ''}`}
                    onClick={() => setAlertType(p)}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <label className="up-label">
              Paziente (opzionale)
              <input
                className="up-input"
                placeholder="es. Rossi Mario"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
              />
            </label>

            <label className="up-label">
              Nota breve (opzionale)
              <input
                className="up-input"
                placeholder="es. Manca impegnativa per visita di mercoledì"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </label>

            {errorMsg && <div className="up-alert error">{errorMsg}</div>}
            {feedback && <div className="up-alert success">{feedback}</div>}

            <button type="submit" className="up-btn danger full" disabled={sending}>
              {sending ? 'Invio...' : 'Invia Segnalazione'}
            </button>
          </form>
        </div>
      )}

      {canSendAlerts && sent.length > 0 && (
        <div className="up-card">
          <h3 style={{ marginTop: 0 }}>Ultime segnalazioni inviate</h3>
          {sent.map((a) => (
            <div key={a.id} className="patient-row" style={{ marginBottom: 8 }}>
              <div className="patient-header">
                <div>
                  <strong>{a.recipientName}</strong> — {a.alert_type}
                  {a.patient_name && <span className="up-muted"> ({a.patient_name})</span>}
                  {a.message && (
                    <div className="up-muted" style={{ fontSize: 12 }}>
                      {a.message}
                    </div>
                  )}
                </div>
                <span className={`tag ${a.resolved ? 'done' : 'warn'}`}>
                  {a.resolved ? 'Risolto' : 'In attesa'}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
