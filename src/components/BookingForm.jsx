import { PATHWAYS } from '../engine/pathwaysConfig';
import { FOLLOWUP_PRESETS, isGenoaHolidayDate } from '../engine/followupWindow';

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

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function BookingForm({ formData, onChange }) {
  const update = (field, value) => onChange({ ...formData, [field]: value });

  const isCustomSelected = formData.presetId === 'custom';
  const customHolidayWarning = (() => {
    if (!isCustomSelected || !formData.customDate) return null;
    const [y, m, d] = formData.customDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (dt.getDay() === 0) return 'La data scelta cade di domenica (ambulatori chiusi).';
    if (isGenoaHolidayDate(dt)) {
      return 'Ambulatori chiusi: festività nazionale o Santo Patrono di Genova (24 giugno).';
    }
    return null;
  })();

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
              onClick={() => {
                if (preset.isCustomDate && !formData.customDate) {
                  onChange({
                    ...formData,
                    presetId: preset.id,
                    customDate: getTodayISO(),
                  });
                } else {
                  update('presetId', preset.id);
                }
              }}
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

      {isCustomSelected && (
        <div style={{ marginTop: '12px' }}>
          <label
            style={{
              display: 'block',
              fontSize: '13px',
              marginBottom: '6px',
              color: 'var(--text-secondary, #a1a1aa)',
            }}
          >
            Scegli la data libera in agenda:
          </label>
          <input
            type="date"
            min={getTodayISO()}
            value={formData.customDate || ''}
            onChange={(e) => update('customDate', e.target.value)}
            style={inputStyle}
          />
          {customHolidayWarning && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                backgroundColor: 'rgba(220, 38, 38, 0.15)',
                border: '1px solid rgba(248, 113, 113, 0.5)',
                color: '#fca5a5',
                fontSize: '13px',
              }}
            >
              {customHolidayWarning}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
