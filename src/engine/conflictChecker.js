function hasOverlap(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear() &&
         a.getMonth() === b.getMonth() &&
         a.getDate() === b.getDate();
}

export function getFreeSlotsForDay(date, pathway, dailySlots, existingAppointments = []) {
  const activeToday = existingAppointments.filter(
    (app) => app.status !== 'annullato' && app.start && isSameDay(new Date(app.start), date)
  );

  // Controllo tetto massimo giornaliero del percorso (se previsto)
  if (pathway.maxSlots) {
    const pathwayCount = activeToday.filter((app) => app.pathwayId === pathway.id).length;
    if (pathwayCount >= pathway.maxSlots) return [];
  }

  // Controllo conflitto fisico sulla stessa stanza
  const roomBookings = activeToday.filter((app) => app.roomId === pathway.roomId);

  return dailySlots.filter((slot) => {
    return !roomBookings.some((booking) =>
      hasOverlap(slot.start, slot.end, new Date(booking.start), new Date(booking.end))
    );
  });
}
