// Festività fisse (formato 'MM-DD') + Patrono di Genova (24 giugno)
const FIXED_HOLIDAYS = new Set([
  '01-01', // Capodanno
  '01-06', // Epifania
  '04-25', // Liberazione
  '05-01', // Festa dei Lavoratori
  '06-02', // Festa della Repubblica
  '06-24', // San Giovanni Battista (Patrono di Genova)
  '08-15', // Ferragosto
  '11-01', // Ognissanti
  '12-08', // Immacolata
  '12-25', // Natale
  '12-26', // Santo Stefano
]);

function getEasterMonday(year) {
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

  // Pasqua + 1 giorno = Lunedì dell'Angelo (Pasquetta)
  return new Date(year, month - 1, day + 1);
}

export function isNonWorkingDay(date) {
  const dayOfWeek = date.getDay();
  // Sabato (6) o Domenica (0)
  if (dayOfWeek === 0 || dayOfWeek === 6) return true;

  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  if (FIXED_HOLIDAYS.has(`${mm}-${dd}`)) return true;

  const easterMonday = getEasterMonday(date.getFullYear());
  if (
    date.getMonth() === easterMonday.getMonth() &&
    date.getDate() === easterMonday.getDate()
  ) {
    return true;
  }

  return false;
}
