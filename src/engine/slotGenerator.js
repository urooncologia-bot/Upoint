function parseTimeToMinutes(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

function buildSlot(date, startMin, durationMin) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, startMin);
  const end = new Date(start.getTime() + durationMin * 60 * 1000);
  const label = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`;
  return { start, end, label };
}

export function generateDailySlots(date, pathway) {
  const slots = [];
  const startMin = parseTimeToMinutes(pathway.startTime);
  const endMin = parseTimeToMinutes(pathway.endTime);
  const step = pathway.slotMinutes;

  // Regola speciale Biopsia Prostatica Standard:
  // max 2 slot tra 08:00 e 09:00 (08:00, 08:30), poi dalle 09:00 in poi
  if (pathway.specialRule === 'biopsia_standard_split') {
    slots.push(buildSlot(date, 8 * 60, step));
    slots.push(buildSlot(date, 8 * 60 + 30, step));
    for (let m = 9 * 60; m + step <= endMin; m += step) {
      slots.push(buildSlot(date, m, step));
    }
    return slots;
  }

  for (let m = startMin; m + step <= endMin; m += step) {
    slots.push(buildSlot(date, m, step));
    if (pathway.maxSlots && slots.length >= pathway.maxSlots) break;
  }

  return slots;
}
