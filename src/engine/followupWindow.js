export const FOLLOWUP_PRESETS = {
  '24h':    { id: '24h',    label: 'Entro 24 ore',    days: 1,    tolerance: 0,   canForceExtra: true },
  '7d':     { id: '7d',     label: '7 giorni',        days: 7,    tolerance: 0.2, canForceExtra: false },
  '15d':    { id: '15d',    label: '15 giorni',       days: 15,   tolerance: 0.2, canForceExtra: false },
  '30d':    { id: '30d',    label: '30 giorni',       days: 30,   tolerance: 0.2, canForceExtra: false },
  '90d':    { id: '90d',    label: '90 giorni',       days: 90,   tolerance: 0.2, canForceExtra: false },
  '180d':   { id: '180d',   label: '180 giorni',      days: 180,  tolerance: 0.2, canForceExtra: false },
  '365d':   { id: '365d',   label: '365 giorni',      days: 365,  tolerance: 0.2, canForceExtra: false },
  'custom': { id: 'custom', label: 'Scegli da agenda', days: null, tolerance: 0,   canForceExtra: false, isCustomDate: true },
};

const DAY_MS = 24 * 60 * 60 * 1000;

// Festività nazionali italiane fisse + Santo Patrono di Genova (24 giugno - San Giovanni Battista)
const GENOA_FIXED_HOLIDAYS = new Set([
  '01-01', // Capodanno
  '01-06', // Epifania
  '04-25', // Festa della Liberazione
  '05-01', // Festa dei Lavoratori
  '06-02', // Festa della Repubblica
  '06-24', // San Giovanni Battista (Santo Patrono di Genova)
  '08-15', // Ferragosto / Assunzione
  '11-01', // Ognissanti
  '12-08', // Immacolata Concezione
  '12-25', // Natale
  '12-26', // Santo Stefano
]);

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function getEasterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

export function isGenoaHolidayDate(date) {
  const d = startOfDay(date);
  const year = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');

  if (GENOA_FIXED_HOLIDAYS.has(`${mm}-${dd}`)) return true;

  const easter = getEasterSunday(year).getTime();
  const easterMonday = easter + DAY_MS;
  const currentMs = d.getTime();

  return currentMs === easter || currentMs === easterMonday;
}

export function getFollowupWindow(presetId, baseDate = new Date(), customDateStr = null) {
  const preset = FOLLOWUP_PRESETS[presetId];
  if (!preset) throw new Error(`Tempistica non valida: ${presetId}`);

  const base = startOfDay(baseDate);

  if (preset.isCustomDate) {
    let chosen = base;
    if (customDateStr) {
      const [y, m, d] = customDateStr.split('-').map(Number);
      chosen = new Date(y, m - 1, d);
    }
    return {
      ...preset,
      targetDate: chosen,
      minDate: chosen,
      maxDate: chosen,
    };
  }

  const baseMs = base.getTime();
  const targetMs = baseMs + preset.days * DAY_MS;
  const deltaDays = preset.tolerance > 0 ? Math.max(1, Math.round(preset.days * preset.tolerance)) : 0;

  return {
    ...preset,
    targetDate: new Date(targetMs),
    minDate: new Date(Math.max(baseMs + DAY_MS, targetMs - deltaDays * DAY_MS)),
    maxDate: new Date(targetMs + deltaDays * DAY_MS),
  };
}

export function isDateInWindow(date, windowRange) {
  const d = startOfDay(date);
  if (isGenoaHolidayDate(d)) return false;

  const ms = d.getTime();
  return ms >= startOfDay(windowRange.minDate).getTime() &&
         ms <= startOfDay(windowRange.maxDate).getTime();
}
