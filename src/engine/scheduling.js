export const PRIORITIES = [
  { code: '24h', label: 'Entro 24 ore', days: 1, color: '#dc2626', textColor: '#ffffff', strict: true },
  { code: '7d',  label: '7 giorni',     days: 7, color: '#ea580c', textColor: '#ffffff', strict: false },
  { code: '30d', label: '30 giorni',    days: 30, color: '#eab308', textColor: '#111827', strict: false },
  { code: '3m',  label: '3 mesi',       days: 90, color: '#16a34a', textColor: '#ffffff', strict: false },
  { code: '6m',  label: '6 mesi',       days: 180, color: '#2563eb', textColor: '#ffffff', strict: false },
  { code: '1y',  label: '1 anno',       days: 365, color: '#f8fafc', textColor: '#111827', strict: false, border: true },
];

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

export function findAvailableDates({ clinic, priorityCode, closures = [], appointments = [] }) {
  const priority = PRIORITIES.find((p) => p.code === priorityCode) || PRIORITIES[2];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let minOffset, maxOffset;
  if (priority.strict) {
    minOffset = 0;
    maxOffset = 1;
  } else {
    const margin = Math.max(1, Math.round(priority.days * 0.1));
    minOffset = Math.max(1, priority.days - margin);
    maxOffset = priority.days + margin;
  }

  const closureSet = new Set(closures.map((c) => c.closure_date));
  const dailySlots = generateTimeSlots(clinic.start_time, clinic.end_time, clinic.slot_duration);

  const bookedByDate = {};
  appointments.forEach((a) => {
    if (!bookedByDate[a.appointment_date]) bookedByDate[a.appointment_date] = new Set();
    bookedByDate[a.appointment_date].add(a.appointment_time.slice(0, 5));
  });

  const inWindow = [];
  let firstAvailableAfter = null;
  const scanLimit = maxOffset + 60;

  for (let offset = minOffset; offset <= scanLimit; offset++) {
    const d = new Date(today);
    d.setDate(today.getDate() + offset);
    const iso = formatDateISO(d);
    const weekday = getIsoWeekday(d);

    if (!clinic.open_days.includes(weekday) || closureSet.has(iso)) continue;

    const taken = bookedByDate[iso] || new Set();
    const freeSlots = dailySlots.filter((s) => !taken.has(s));

    if (freeSlots.length > 0) {
      const entry = { date: iso, freeSlots, firstSlot: freeSlots[0], totalFree: freeSlots.length };
      if (offset <= maxOffset) {
        inWindow.push(entry);
      } else if (!firstAvailableAfter) {
        firstAvailableAfter = entry;
      }
    }
  }

  let firstOpenDateInWindow = null;
  for (let offset = minOffset; offset <= maxOffset; offset++) {
    const d = new Date(today);
    d.setDate(today.getDate() + offset);
    const iso = formatDateISO(d);
    if (clinic.open_days.includes(getIsoWeekday(d)) && !closureSet.has(iso)) {
      firstOpenDateInWindow = { date: iso, extraTime: clinic.end_time.slice(0, 5) };
      break;
    }
  }

  return {
    inWindow,
    firstAvailableAfter,
    firstOpenDateInWindow,
    windowRange: { minOffset, maxOffset },
  };
}
