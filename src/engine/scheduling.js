export const PRIORITIES = [
  { code: '24h',    label: 'Entro 24 ore',    days: 1,    color: '#dc2626', textColor: '#ffffff', strict: true },
  { code: '7d',     label: '7 giorni',        days: 7,    color: '#ea580c', textColor: '#ffffff', strict: false },
  { code: '15d',    label: '15 giorni',       days: 15,   color: '#f59e0b', textColor: '#111827', strict: false },
  { code: '30d',    label: '30 giorni',       days: 30,   color: '#eab308', textColor: '#111827', strict: false },
  { code: '3m',     label: '90 giorni',       days: 90,   color: '#16a34a', textColor: '#ffffff', strict: false },
  { code: '6m',     label: '180 giorni',      days: 180,  color: '#2563eb', textColor: '#ffffff', strict: false },
  { code: '1y',     label: '365 giorni',      days: 365,  color: '#f8fafc', textColor: '#111827', strict: false, border: true },
  { code: 'custom', label: 'Scegli da agenda', days: null, color: '#7c3aed', textColor: '#ffffff', strict: false, isCustomDate: true },
];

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

export function isGenoaHoliday(date) {
  const year = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const mmdd = `${mm}-${dd}`;

  if (GENOA_FIXED_HOLIDAYS.has(mmdd)) return true;

  const easter = getEasterSunday(year);
  const easterMonday = new Date(easter);
  easterMonday.setDate(easter.getDate() + 1);

  const iso = formatDateISO(date);
  if (iso === formatDateISO(easter) || iso === formatDateISO(easterMonday)) {
    return true;
  }

  return false;
}

export function formatDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateIT(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

function getIsoWeekday(date) {
  const day = date.getDay();
  return day === 0 ? 7 : day;
}

function timeToMinutes(t) {
  if (!t) return 0;
  const [h, m] = String(t).slice(0, 5).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

// Calcola se la data è il 1°, 2°, 3°, 4° o 5° giorno della settimana del mese
export function getNthWeekdayOfMonth(date) {
  return Math.floor((date.getDate() - 1) / 7) + 1;
}

// True se la prestazione ha una cadenza specifica (settimane del mese oppure ogni 15 giorni)
export function hasSpecificRecurrence(clinic) {
  if (!clinic) return false;
  const hasMonthly =
    Array.isArray(clinic.monthly_weeks) &&
    clinic.monthly_weeks.length > 0 &&
    clinic.monthly_weeks.length < 5;
  const hasBiweekly = Boolean(clinic.biweekly_anchor_date);
  return hasMonthly || hasBiweekly;
}

// Verifica se una data rispetta la cadenza della singola prestazione
export function matchesClinicRecurrence(clinic, dateObj) {
  if (!clinic) return false;
  const weekday = getIsoWeekday(dateObj);
  if (!Array.isArray(clinic.open_days) || !clinic.open_days.includes(weekday)) {
    return false;
  }

  if (clinic.biweekly_anchor_date) {
    const [ay, am, ad] = String(clinic.biweekly_anchor_date).slice(0, 10).split('-').map(Number);
    if (ay && am && ad) {
      const anchorUtc = Date.UTC(ay, am - 1, ad);
      const targetUtc = Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
      const diffDays = Math.round((targetUtc - anchorUtc) / 86400000);
      const mod14 = ((diffDays % 14) + 14) % 14;
      if (mod14 >= 7) {
        return false;
      }
    }
  }

  if (Array.isArray(clinic.monthly_weeks) && clinic.monthly_weeks.length > 0) {
    const nth = getNthWeekdayOfMonth(dateObj);
    if (!clinic.monthly_weeks.includes(nth)) {
      return false;
    }
  }

  return true;
}

// Se la prestazione è generale (es. Lun-Ven tutte le settimane) e condivide la stanza
// con una prestazione a cadenza specifica (es. Urodinamica 1° e 3° lunedì), restituisce
// la prestazione specifica che occupa la stanza in quella data/fascia oraria.
export function getRoomPreemptingClinic(clinic, dateObj, allClinics = []) {
  if (!clinic?.room_id || !Array.isArray(allClinics) || allClinics.length === 0) {
    return null;
  }
  // Una prestazione con cadenza specifica ha già la priorità
  if (hasSpecificRecurrence(clinic)) return null;

  const myStart = timeToMinutes(clinic.start_time);
  const myEnd = timeToMinutes(clinic.end_time);

  for (const other of allClinics) {
    if (!other || other.id === clinic.id || other.active === false) continue;
    if (other.room_id !== clinic.room_id) continue;
    if (!hasSpecificRecurrence(other)) continue;
    if (!matchesClinicRecurrence(other, dateObj)) continue;

    const otherStart = timeToMinutes(other.start_time);
    const otherEnd = timeToMinutes(other.end_time);
    if (myStart < otherEnd && otherStart < myEnd) {
      return other;
    }
  }

  return null;
}

export function generateTimeSlots(startTime, endTime, durationMin) {
  const slots = [];
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  let current = sh * 60 + sm;
  const end = eh * 60 + em;

  while (current < end) {
    const hh = String(Math.floor(current / 60)).padStart(2, '0');
    const mm = String(current % 60).padStart(2, '0');
    slots.push(`${hh}:${mm}`);
    current += Number(durationMin || 15);
  }
  return slots;
}

export function getSlotsForSpecificDate({
  clinic,
  dateISO,
  closures = [],
  appointments = [],
  allClinics = [],
}) {
  if (!clinic || !dateISO) {
    return { isOpen: false, reason: 'Data non selezionata', freeSlots: [], extraTime: null };
  }

  const [y, m, d] = dateISO.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  const weekday = getIsoWeekday(dateObj);
  const closureSet = new Set(closures.map((c) => c.closure_date));

  if (isGenoaHoliday(dateObj)) {
    return {
      isOpen: false,
      reason: 'Ambulatorio chiuso per festività nazionale o Santo Patrono di Genova (24 giugno).',
      freeSlots: [],
      extraTime: null,
    };
  }

  if (closureSet.has(dateISO)) {
    return {
      isOpen: false,
      reason: 'Ambulatorio chiuso in questa data.',
      freeSlots: [],
      extraTime: null,
    };
  }

  if (!clinic.open_days.includes(weekday)) {
    return {
      isOpen: false,
      reason: 'Questo ambulatorio non è attivo nel giorno della settimana selezionato.',
      freeSlots: [],
      extraTime: null,
    };
  }

  if (!matchesClinicRecurrence(clinic, dateObj)) {
    return {
      isOpen: false,
      reason: 'Ambulatorio non attivo in questa settimana del mese (cadenza programmata).',
      freeSlots: [],
      extraTime: null,
    };
  }

  const preemptedBy = getRoomPreemptingClinic(clinic, dateObj, allClinics);
  if (preemptedBy) {
    return {
      isOpen: false,
      reason: `Stanza occupata da "${preemptedBy.name}" in questa data (cadenza riservata).`,
      freeSlots: [],
      extraTime: null,
    };
  }

  const dailySlots = generateTimeSlots(clinic.start_time, clinic.end_time, clinic.slot_duration);
  const taken = new Set(
    appointments
      .filter((a) => a.appointment_date === dateISO)
      .map((a) => a.appointment_time.slice(0, 5))
  );
  const freeSlots = dailySlots.filter((s) => !taken.has(s));

  return {
    isOpen: true,
    reason: null,
    freeSlots,
    firstSlot: freeSlots[0] || null,
    totalFree: freeSlots.length,
    extraTime: clinic.end_time.slice(0, 5),
  };
}

export function findAvailableDates({
  clinic,
  priorityCode,
  customDateISO = null,
  closures = [],
  appointments = [],
  allClinics = [],
}) {
  const priority = PRIORITIES.find((p) => p.code === priorityCode) || PRIORITIES[3];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const closureSet = new Set(closures.map((c) => c.closure_date));
  const dailySlots = generateTimeSlots(clinic.start_time, clinic.end_time, clinic.slot_duration);

  const bookedByDate = {};
  appointments.forEach((a) => {
    if (!bookedByDate[a.appointment_date]) bookedByDate[a.appointment_date] = new Set();
    bookedByDate[a.appointment_date].add(a.appointment_time.slice(0, 5));
  });

  const isClinicClosedOnDate = (dateObj, isoStr) => {
    if (!matchesClinicRecurrence(clinic, dateObj)) return true;
    if (getRoomPreemptingClinic(clinic, dateObj, allClinics)) return true;
    if (closureSet.has(isoStr)) return true;
    if (isGenoaHoliday(dateObj)) return true;
    return false;
  };

  if (priority.isCustomDate) {
    if (!customDateISO) {
      return {
        inWindow: [],
        idealDateISO: null,
        firstAvailableAfter: null,
        firstOpenDateInWindow: null,
        windowRange: { minOffset: 0, maxOffset: 0, targetOffset: null },
        customStatus: null,
      };
    }

    const customStatus = getSlotsForSpecificDate({
      clinic,
      dateISO: customDateISO,
      closures,
      appointments,
      allClinics,
    });

    const inWindow =
      customStatus.isOpen && customStatus.freeSlots.length > 0
        ? [
            {
              date: customDateISO,
              offsetDays: null,
              distanceFromTarget: 0,
              isExactTarget: true,
              isRecommended: true,
              freeSlots: customStatus.freeSlots,
              firstSlot: customStatus.firstSlot,
              totalFree: customStatus.totalFree,
            },
          ]
        : [];

    return {
      inWindow,
      idealDateISO: customDateISO,
      firstAvailableAfter: null,
      firstOpenDateInWindow: customStatus.isOpen
        ? { date: customDateISO, extraTime: customStatus.extraTime }
        : null,
      windowRange: { minOffset: 0, maxOffset: 0, targetOffset: null },
      customStatus,
    };
  }

  let minOffset, maxOffset;
  if (priority.strict) {
    minOffset = 0;
    maxOffset = 1;
  } else {
    const margin = Math.max(1, Math.round(priority.days * 0.2));
    minOffset = Math.max(1, priority.days - margin);
    maxOffset = priority.days + margin;
  }

  const targetOffset = priority.days;
  const inWindowRaw = [];
  let firstAvailableAfter = null;
  const scanLimit = maxOffset + 90;

  for (let offset = minOffset; offset <= scanLimit; offset++) {
    const d = new Date(today);
    d.setDate(today.getDate() + offset);
    const iso = formatDateISO(d);

    if (isClinicClosedOnDate(d, iso)) continue;

    const taken = bookedByDate[iso] || new Set();
    const freeSlots = dailySlots.filter((s) => !taken.has(s));

    if (freeSlots.length > 0) {
      const distanceFromTarget = Math.abs(offset - targetOffset);
      const entry = {
        date: iso,
        offsetDays: offset,
        distanceFromTarget,
        isExactTarget: offset === targetOffset,
        freeSlots,
        firstSlot: freeSlots[0],
        totalFree: freeSlots.length,
      };
      if (offset <= maxOffset) {
        inWindowRaw.push(entry);
      } else if (!firstAvailableAfter) {
        firstAvailableAfter = entry;
      }
    }
  }

  const inWindow = [...inWindowRaw].sort((a, b) => {
    if (a.distanceFromTarget !== b.distanceFromTarget) {
      return a.distanceFromTarget - b.distanceFromTarget;
    }
    return a.offsetDays - b.offsetDays;
  });

  if (inWindow.length > 0) {
    inWindow[0].isRecommended = true;
  }

  let firstOpenDateInWindow = null;
  for (let offset = minOffset; offset <= maxOffset; offset++) {
    const d = new Date(today);
    d.setDate(today.getDate() + offset);
    const iso = formatDateISO(d);
    if (!isClinicClosedOnDate(d, iso)) {
      firstOpenDateInWindow = { date: iso, extraTime: clinic.end_time.slice(0, 5) };
      break;
    }
  }

  const targetDateObj = new Date(today);
  targetDateObj.setDate(today.getDate() + targetOffset);

  return {
    inWindow,
    idealDateISO: formatDateISO(targetDateObj),
    firstAvailableAfter,
    firstOpenDateInWindow,
    windowRange: { minOffset, maxOffset, targetOffset },
    customStatus: null,
  };
}
