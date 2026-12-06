import { PATHWAYS } from '../engine/pathwaysConfig';
import { FOLLOWUP_PRESETS } from '../engine/followupWindow';

const inputStyle = {
  width: '100%',
  height: '48px',
  padding: '0 12px',
  borderRadius: '8px',
  border: '1px solid var(--border-color)',
  backgroundColor: 'var(--bg-card)',
  color: 'var(--text-primary)',
  fontSize: '16px',
  marginBottom: '10px',
};

export default function BookingForm({ formData, onChange }) {
  const update = (field, value) => onChange({ ...formData, [field]: value });

  return (
    <section style={{ padding: '16px' }}>
      <input
        type="text"
        placeholder="Nome paziente *"
        value={formData.firstName}
        onChange={(e) => update('firstName', e.target.value)}
        style={inputStyle}
      />
      <input
        type="text"
        placeholder="Cognome paziente *"
        value={formData.lastName}
        onChange={(e) => update('lastName', e.target.value)}
        style={inputStyle}
      />
      <input
        type="date"
        aria-label="Data di nascita (opzionale)"
        value={formData.birthDate}
        onChange={(e) => update('birthDate', e.target.value)}
        style={inputStyle}
      />

      <select
        value={formData.pathwayId}
        onChange={(e) => update('pathwayId', e.target.value)}
        style={inputStyle}
      >
        <option value="">Seleziona tipo di esame *</option>
        {Object.values(PATHWAYS).map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '6px' }}>
        {Object.values(FOLLOWUP_PRESETS).map((preset) => {
          const active = formData.presetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => update('presetId', preset.id)}
              style={{
                flex: '1 1 30%',
                minHeight: '44px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: active ? 'var(--btn-primary-bg)' : 'var(--bg-card)',
                color: active ? 'var(--btn-primary-text)' : 'var(--text-primary)',
                fontWeight: active ? '700' : '500',
                cursor: 'pointer',
              }}
            >
              {preset.label.replace('Entro ', '')}
            </button>
          );
        })}
      </div>
    </section>
  );
}
