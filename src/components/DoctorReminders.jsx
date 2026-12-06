export default function DoctorReminders({ reminders = [] }) {
  if (reminders.length === 0) return null;

  return (
    <section
      style={{
        margin: '12px 16px 0',
        padding: '12px',
        borderRadius: '10px',
        border: '2px solid var(--slot-force-border)',
        backgroundColor: 'var(--bg-card)',
      }}
    >
      <div style={{ fontWeight: '700', marginBottom: '8px', fontSize: '15px' }}>
        Promemoria richieste ({reminders.length})
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {reminders.map((item) => {
          const dateLabel = item.start_at
            ? new Date(item.start_at).toLocaleDateString('it-IT', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })
            : 'Da definire';

          return (
            <div
              key={item.id}
              style={{
                padding: '8px 10px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-main)',
                border: '1px solid var(--border-color)',
                fontSize: '14px',
              }}
            >
              <div style={{ fontWeight: '700' }}>{item.patient_display}</div>
              <div style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
                {item.pathway_name} • {dateLabel}
              </div>
              {item.missing_request && (
                <div style={{ color: 'var(--slot-force-border)', fontWeight: '600', marginTop: '4px' }}>
                  • Manca richiesta
                </div>
              )}
              {item.nurse_note && (
                <div style={{ marginTop: '4px' }}>
                  <strong>Nota infermiera:</strong> {item.nurse_note}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
