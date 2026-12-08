const DAY_LABELS = [
  { id: 1, short: 'Lun', full: 'Lunedì' },
  { id: 2, short: 'Mar', full: 'Martedì' },
  { id: 3, short: 'Mer', full: 'Mercoledì' },
  { id: 4, short: 'Gio', full: 'Giovedì' },
  { id: 5, short: 'Ven', full: 'Venerdì' },
  { id: 6, short: 'Sab', full: 'Sabato' },
];

const TIME_BANDS = [
  { id: 'AM', label: 'Mattina', range: '08:00–13:00', startMin: 0, endMin: 13 * 60 },
  { id: 'PM', label: 'Pomeriggio', range: '13:00–19:00', startMin: 13 * 60, endMin: 24 * 60 },
];

export function timeToMinutes(t) {
  if (!t) return 0;
  const [h, m] = String(t).slice(0, 5).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function getIsoWeekday(dateObj) {
  const jsDay = dateObj.getDay(); // 0=Dom, 1=Lun...
  return jsDay === 0 ? 7 : jsDay;
}

export function enumerateDates(startISO, endISO) {
  const out = [];
  if (!startISO || !endISO) return out;
  const cur = new Date(`${startISO}T00:00:00`);
  const end = new Date(`${endISO}T00:00:00`);
  while (cur <= end) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    out.push({
      iso: `${y}-${m}-${d}`,
      weekday: getIsoWeekday(cur),
    });
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

export function getClinicDailyCapacity(clinic) {
  if (!clinic || !clinic.active) return 0;
  const start = timeToMinutes(clinic.start_time);
  const end = timeToMinutes(clinic.end_time);
  const dur = Number(clinic.slot_duration) || 15;
  if (end <= start || dur <= 0) return 0;
  return Math.floor((end - start) / dur);
}

export function computeEfficiencyAnalytics({
  clinics = [],
  rooms = [],
  appointments = [],
  closures = [],
  devices = [],
  roomDevices = [],
  matrix = [],
  startDate,
  endDate,
  simulatedOverrides = {},
}) {
  // 1. Applica eventuali simulazioni What-If in memoria senza toccare il DB
  const effectiveClinics = clinics
    .filter((c) => c.active)
    .map((c) => {
      const ov = simulatedOverrides[c.id];
      return ov ? { ...c, ...ov } : c;
    });

  const dateList = enumerateDates(startDate, endDate);

  // Mappa chiusure: clinicId -> Set(closure_date)
  const closureMap = {};
  closures.forEach((cl) => {
    if (!closureMap[cl.clinic_id]) closureMap[cl.clinic_id] = new Set();
    closureMap[cl.clinic_id].add(cl.closure_date);
  });

  // Raggruppa appuntamenti anonimi per prestazione e per data
  const apptsByClinic = {};
  appointments.forEach((a) => {
    if (!apptsByClinic[a.clinic_id]) apptsByClinic[a.clinic_id] = [];
    apptsByClinic[a.clinic_id].push(a);
  });

  let globalBooked = 0;
  let globalCapacity = 0;
  let globalOverbookingSessions = 0;
  let globalTotalSessions = 0;
  let globalLeadDaysSum = 0;
  let globalLeadCount = 0;

  // 2. Metriche per singola Prestazione
  const clinicMetrics = effectiveClinics.map((clinic) => {
    const dailyCap = getClinicDailyCapacity(clinic);
    const openDays = clinic.open_days || [];
    const closedSet = closureMap[clinic.id] || new Set();
    const clinicAppts = apptsByClinic[clinic.id] || [];

    const sessionDates = dateList.filter(
      (d) => openDays.includes(d.weekday) && !closedSet.has(d.iso)
    );

    const theoreticalCapacity = sessionDates.length * dailyCap;
    const bookedCount = clinicAppts.length;
    const saturationPct =
      theoreticalCapacity > 0 ? Math.round((bookedCount / theoreticalCapacity) * 100) : 0;

    // Conteggio appuntamenti per giornata per rilevare Overbooking
    const countByDate = {};
    let leadSum = 0;
    let leadN = 0;
    let forcedCount = 0;

    clinicAppts.forEach((a) => {
      countByDate[a.appointment_date] = (countByDate[a.appointment_date] || 0) + 1;

      if (a.created_at && a.appointment_date) {
        const createdDay = new Date(String(a.created_at).slice(0, 10) + 'T00:00:00');
        const apptDay = new Date(`${a.appointment_date}T00:00:00`);
        const diffDays = Math.max(0, Math.round((apptDay - createdDay) / (1000 * 60 * 60 * 24)));
        leadSum += diffDays;
        leadN += 1;
      }

      const isForcedByDate =
        a.first_available_date && a.appointment_date < a.first_available_date;
      if (a.is_forced_advance || isForcedByDate || a.is_extra_slot) {
        forcedCount += 1;
      }
    });

    const allInvolvedDates = new Set([
      ...sessionDates.map((s) => s.iso),
      ...Object.keys(countByDate),
    ]);

    let overbookingSessions = 0;
    allInvolvedDates.forEach((iso) => {
      const dayBooked = countByDate[iso] || 0;
      if (dayBooked > dailyCap && dayBooked > 0) {
        overbookingSessions += 1;
      }
    });

    const totalSessions = allInvolvedDates.size;
    const overbookingPct =
      totalSessions > 0 ? Math.round((overbookingSessions / totalSessions) * 100) : 0;
    const avgLeadTimeDays = leadN > 0 ? Number((leadSum / leadN).toFixed(1)) : 0;
    const forcedAdvancePct =
      bookedCount > 0 ? Math.round((forcedCount / bookedCount) * 100) : 0;

    let status = 'optimal'; // 'under' | 'optimal' | 'critical'
    if (saturationPct < 70) status = 'under';
    else if (saturationPct > 95 || overbookingSessions > 0) status = 'critical';

    globalBooked += bookedCount;
    globalCapacity += theoreticalCapacity;
    globalOverbookingSessions += overbookingSessions;
    globalTotalSessions += totalSessions;
    globalLeadDaysSum += leadSum;
    globalLeadCount += leadN;

    const assignedRoom = rooms.find((r) => r.id === clinic.room_id) || null;

    return {
      clinic,
      room: assignedRoom,
      dailyCap,
      bookedCount,
      theoreticalCapacity,
      saturationPct,
      status,
      overbookingSessions,
      totalSessions,
      overbookingPct,
      avgLeadTimeDays,
      forcedCount,
      forcedAdvancePct,
    };
  });

  const globalSaturationPct =
    globalCapacity > 0 ? Math.round((globalBooked / globalCapacity) * 100) : 0;
  const globalOverbookingPct =
    globalTotalSessions > 0
      ? Math.round((globalOverbookingSessions / globalTotalSessions) * 100)
      : 0;
  const globalAvgLeadTimeDays =
    globalLeadCount > 0 ? Number((globalLeadDaysSum / globalLeadCount).toFixed(1)) : 0;

  const mostCritical =
    [...clinicMetrics].sort(
      (a, b) =>
        b.saturationPct - a.saturationPct || b.overbookingSessions - a.overbookingSessions
    )[0] || null;

  // 3. Mappa Termica Stanze (Stanze x [Giorni x Fasce AM/PM])
  const columns = [];
  DAY_LABELS.forEach((day) => {
    TIME_BANDS.forEach((band) => {
      columns.push({
        key: `${day.id}_${band.id}`,
        dayId: day.id,
        dayShort: day.short,
        dayFull: day.full,
        bandId: band.id,
        bandLabel: band.label,
        bandRange: band.range,
      });
    });
  });

  const heatmapRows = rooms.map((room) => {
    const roomClinics = effectiveClinics.filter((c) => c.room_id === room.id);

    const cells = columns.map((col) => {
      const bandObj = TIME_BANDS.find((b) => b.id === col.bandId);
      const matchingClinics = roomClinics.filter((c) => {
        if (!(c.open_days || []).includes(col.dayId)) return false;
        const cStart = timeToMinutes(c.start_time);
        const cEnd = timeToMinutes(c.end_time);
        return cStart < bandObj.endMin && bandObj.startMin < cEnd;
      });

      if (matchingClinics.length === 0) {
        return {
          ...col,
          active: false,
          occupancyPct: 0,
          booked: 0,
          capacity: 0,
          clinicNames: [],
          level: 'empty',
        };
      }

      let cellCapacity = 0;
      let cellBooked = 0;

      matchingClinics.forEach((c) => {
        const closedSet = closureMap[c.id] || new Set();
        const cStart = Math.max(timeToMinutes(c.start_time), bandObj.startMin);
        const cEnd = Math.min(timeToMinutes(c.end_time), bandObj.endMin);
        const dur = Number(c.slot_duration) || 15;
        const slotsInBand = cEnd > cStart && dur > 0 ? Math.floor((cEnd - cStart) / dur) : 0;

        const openOccurrences = dateList.filter(
          (d) => d.weekday === col.dayId && !closedSet.has(d.iso)
        ).length;

        cellCapacity += openOccurrences * slotsInBand;

        const cAppts = (apptsByClinic[c.id] || []).filter((a) => {
          const dObj = new Date(`${a.appointment_date}T00:00:00`);
          if (getIsoWeekday(dObj) !== col.dayId) return false;
          const aMin = timeToMinutes(a.appointment_time);
          return aMin >= bandObj.startMin && aMin < bandObj.endMin;
        });

        cellBooked += cAppts.length;
      });

      const occupancyPct =
        cellCapacity > 0 ? Math.round((cellBooked / cellCapacity) * 100) : 0;

      let level = 'balanced'; // 'cold' (<50), 'balanced' (50-80), 'high' (81-95), 'peak' (>95)
      if (occupancyPct < 50) level = 'cold';
      else if (occupancyPct <= 80) level = 'balanced';
      else if (occupancyPct <= 95) level = 'high';
      else level = 'peak';

      return {
        ...col,
        active: true,
        occupancyPct,
        booked: cellBooked,
        capacity: cellCapacity,
        clinicNames: matchingClinics.map((c) => c.name),
        level,
      };
    });

    return {
      room,
      cells,
    };
  });

  // 4. Motore di Alert & Suggerimenti (Matrice Presidi x Stanze x Saturazione)
  const roomDevMap = {};
  roomDevices.forEach((rd) => {
    if (!roomDevMap[rd.room_id]) roomDevMap[rd.room_id] = new Set();
    roomDevMap[rd.room_id].add(rd.device_id);
  });

  const reqMap = {};
  matrix.forEach((m) => {
    reqMap[`${m.clinic_id}_${m.device_id}`] = m.requirement;
  });

  const alerts = [];
  const activeDevices = devices.filter((d) => d.active !== false);

  // Controllo incompatibilità tecniche e avvisi presidi utili
  clinicMetrics.forEach((cm) => {
    const { clinic, room } = cm;
    if (!room) return;
    const presentDevs = roomDevMap[room.id] || new Set();

    activeDevices.forEach((dev) => {
      const req = reqMap[`${clinic.id}_${dev.id}`] || 'inutile';
      if (req === 'indispensabile' && !presentDevs.has(dev.id)) {
        alerts.push({
          id: `incomp_${clinic.id}_${dev.id}`,
          severity: 'error',
          type: 'Incompatibilità Presidio',
          title: `${clinic.name} in ${room.name}`,
          detail: `Manca il presidio INDISPENSABILE "${dev.name}" nella stanza assegnata.`,
        });
      } else if (req === 'utile' && !presentDevs.has(dev.id)) {
        alerts.push({
          id: `warn_${clinic.id}_${dev.id}`,
          severity: 'warning',
          type: 'Presidio Utile Assente',
          title: `${clinic.name} in ${room.name}`,
          detail: `Il presidio "${dev.name}" (marcato come Utile) non è presente in questa stanza.`,
        });
      }
    });
  });

  // Controllo spreco asset High-Tech e suggerimenti di ribilanciamento
  const overloadedTechClinics = clinicMetrics.filter((cm) => {
    if (cm.saturationPct <= 85 && cm.overbookingSessions === 0) return false;
    return activeDevices.some(
      (dev) => reqMap[`${cm.clinic.id}_${dev.id}`] === 'indispensabile'
    );
  });

  clinicMetrics.forEach((cm) => {
    const { clinic, room } = cm;
    if (!room) return;
    const presentDevs = roomDevMap[room.id] || new Set();
    const highTechInRoom = activeDevices.filter(
      (dev) => dev.is_high_tech && presentDevs.has(dev.id)
    );
    if (highTechInRoom.length === 0) return;

    const usesAnyHighTech = highTechInRoom.some((dev) => {
      const r = reqMap[`${clinic.id}_${dev.id}`] || 'inutile';
      return r === 'indispensabile' || r === 'utile';
    });

    if (!usesAnyHighTech) {
      const techNames = highTechInRoom.map((d) => d.name).join(', ');
      if (overloadedTechClinics.length > 0) {
        const target = overloadedTechClinics[0];
        alerts.push({
          id: `waste_${clinic.id}_${room.id}`,
          severity: 'warning',
          type: 'Spreco di Asset High-Tech',
          title: `${room.name} sottoutilizzata per dotazione`,
          detail: `"${clinic.name}" occupa ${room.name} (${techNames}) senza usarli, mentre "${target.clinic.name}" è al ${target.saturationPct}% di saturazione.`,
        });
      }

      // Cerca una stanza fredda senza vincoli violati per suggerire lo spostamento
      const coldRoomRow = heatmapRows.find((hr) => {
        if (hr.room.id === room.id) return false;
        const avgOcc =
          hr.cells.filter((c) => c.active).reduce((s, c) => s + c.occupancyPct, 0) /
          Math.max(1, hr.cells.filter((c) => c.active).length);
        const rDevs = roomDevMap[hr.room.id] || new Set();
        const compatible = activeDevices.every((dev) => {
          const r = reqMap[`${clinic.id}_${dev.id}`] || 'inutile';
          return r !== 'indispensabile' || rDevs.has(dev.id);
        });
        return compatible && avgOcc < 55;
      });

      if (coldRoomRow) {
        alerts.push({
          id: `rebal_${clinic.id}_${coldRoomRow.room.id}`,
          severity: 'info',
          type: 'Suggerimento Ribilanciamento',
          title: `Sposta "${clinic.name}" in ${coldRoomRow.room.name}`,
          detail: `Libererebbe fasce attrezzate in ${room.name} sfruttando la disponibilità di ${coldRoomRow.room.name}.`,
        });
      }
    }
  });

  return {
    kpis: {
      globalSaturationPct,
      mostCritical,
      globalOverbookingSessions,
      globalOverbookingPct,
      globalAvgLeadTimeDays,
    },
    clinicMetrics,
    heatmap: {
      columns,
      rows: heatmapRows,
    },
    alerts,
  };
}
