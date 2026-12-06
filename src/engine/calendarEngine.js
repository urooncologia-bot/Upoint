import { isDateInWindow } from './followupWindow';
import { generateDailySlots } from './slotGenerator';
import { getFreeSlotsForDay } from './conflictChecker';

export function buildMonthGrid({ year, monthIndex, pathway, windowRange, existingAppointments = [] }) {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const days = [];

  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, monthIndex, day);
    const isoWeekday = date.getDay() === 0 ? 7 : date.getDay();

    const inWindow = isDateInWindow(date, windowRange);
    const validWeekday = pathway.allowedWeekdays.includes(isoWeekday);

    if (!inWindow || !validWeekday) {
      days.push({ date, dayNumber: day, status: 'disabled', freeSlots: [] });
      continue;
    }

    const theoreticalSlots = generateDailySlots(date, pathway);
    const freeSlots = getFreeSlotsForDay(date, pathway, theoreticalSlots, existingAppointments);

    if (freeSlots.length > 0) {
      days.push({ date, dayNumber: day, status: 'yellow', freeSlots });
    } else if (windowRange.canForceExtra) {
      days.push({ date, dayNumber: day, status: 'forceable_24h', freeSlots: [] });
    } else {
      days.push({ date, dayNumber: day, status: 'full', freeSlots: [] });
    }
  }

  return days;
}
