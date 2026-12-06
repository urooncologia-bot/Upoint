export const FOLLOWUP_PRESETS = {
  '24h': { id: '24h', label: 'Entro 24 ore', days: 1, tolerance: 0, canForceExtra: true },
  '72h': { id: '72h', label: 'Entro 72 ore', days: 3, tolerance: 0, canForceExtra: false },
  '10d': { id: '10d', label: 'Entro 10 giorni', days: 10, tolerance: 0.1, canForceExtra: false },
  '1m':  { id: '1m',  label: 'Entro 1 mese', days: 30, tolerance: 0.1, canForceExtra: false },
  '3m':  { id: '3m',  label: 'Entro 3 mesi', days: 90, tolerance: 0.1, canForceExtra: false },
  '6m':  { id: '6m',  label: 'Entro 6 mesi', days: 180, tolerance: 0.1, canForceExtra: false },
  '12m': { id: '12m', label: 'Entro 12 mesi', days: 365, tolerance: 0.1, canForceExtra: false },
};

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function getFollowupWindow(presetId, baseDate = new Date()) {
  const preset = FOLLOWUP_PRESETS[presetId];
  if (!preset) throw new Error(`Tempistica non valida: ${presetId}`);

  const base = startOfDay(baseDate).getTime();
  const targetMs = base + preset.days * DAY_MS;
  const deltaDays = Math.round(preset.days * preset.tolerance);

  return {
    ...preset,
    targetDate: new Date(targetMs),
    minDate: new Date(targetMs - deltaDays * DAY_MS),
    maxDate: new Date(targetMs + deltaDays * DAY_MS),
  };
}

export function isDateInWindow(date, windowRange) {
  const d = startOfDay(date).getTime();
  return d >= startOfDay(windowRange.minDate).getTime() &&
         d <= startOfDay(windowRange.maxDate).getTime();
}
