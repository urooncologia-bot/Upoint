import { isGenoaHoliday } from './scheduling';

function normalizeHeader(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function splitCsvLine(line, delimiter) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseFlexibleDate(raw) {
  const val = String(raw || '').trim();
  if (!val) return null;

  let m = val.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) {
      return {
        iso: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        dateObj: dt,
      };
    }
    return null;
  }

  m = val.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) {
      return {
        iso: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        dateObj: dt,
      };
    }
  }

  return null;
}

function parseFlexibleTime(raw) {
  const val = String(raw || '').trim();
  if (!val) return null;
  const m = val.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function getIsoWeekday(date) {
  const day = date.getDay();
  return day === 0 ? 7 : day;
}

export function buildSampleCsvContent(clinics = []) {
  const activeClinics = clinics.filter((c) => c.active);
  const firstClinicName = activeClinics[0]?.name || 'Prima Visita';
  const secondClinicName = activeClinics[1]?.name || firstClinicName;

  const lines = [
    'Data;Ora;Ambulatorio;Cognome;Nome;DataNascita;Telefono;Note',
    `15/01/2027;09:00;${firstClinicName};Rossi;Mario;12/05/1958;3331234567;Importato da vecchio gestionale`,
    `15/01/2027;09:30;${secondClinicName};Bianchi;Anna;04/11/1964;3409876543;Controllo post-operatorio`,
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export function parseAgendaCsvText(csvText, clinics = [], defaultClinicId = '') {
  const cleanText = String(csvText || '').replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    return { rows: [], error: 'Il file CSV selezionato è vuoto.' };
  }

  const rawLines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length < 2) {
    return {
      rows: [],
      error: 'Il file deve contenere almeno la riga delle intestazioni e una riga di appuntamento.',
    };
  }

  const semiCount = (rawLines[0].match(/;/g) || []).length;
  const commaCount = (rawLines[0].match(/,/g) || []).length;
  const delimiter = semiCount >= commaCount ? ';' : ',';

  const headers = splitCsvLine(rawLines[0], delimiter).map(normalizeHeader);

  const findExactCol = (aliases) => headers.findIndex((h) => aliases.includes(h));
  const findCol = (aliases, excludeAliases = []) => {
    const exact = findExactCol(aliases);
    if (exact !== -1) return exact;
    return headers.findIndex(
      (h) =>
        !excludeAliases.some((ex) => h.includes(ex)) &&
        aliases.some((alias) => h.includes(alias))
    );
  };

  const colDate = findCol(['data', 'date', 'giorno', 'dataappuntamento'], ['nascita']);
  const colTime = findCol(['ora', 'orario', 'time', 'inizio']);
  const colClinic = findCol(['ambulatorio', 'prestazione', 'visita', 'clinic', 'servizio']);
  const colLast = findCol(['cognome', 'lastname', 'surname']);
  const colFirst = findCol(['nome', 'firstname', 'name'], ['cognome', 'lastname', 'surname']);
  const colFullName = findCol(['paziente', 'nominativo', 'patient']);
  const colDob = findCol(['datanascita', 'nascita', 'dob', 'birthdate']);
  const colPhone = findCol(['telefono', 'cellulare', 'tel', 'phone']);
  const colNotes = findCol(['note', 'notes', 'motivo', 'descrizione']);

  if (colDate === -1) {
    return {
      rows: [],
      error: 'Colonna "Data" non trovata nella prima riga del file CSV.',
    };
  }

  const activeClinics = clinics.filter((c) => c.active);
  const defaultClinic = activeClinics.find((c) => c.id === defaultClinicId) || null;

  const findMatchingClinic = (rawClinicName) => {
    const clean = String(rawClinicName || '').trim().toLowerCase();
    if (!clean) return defaultClinic;
    return (
      activeClinics.find((c) => c.name.trim().toLowerCase() === clean) ||
      activeClinics.find((c) => c.name.trim().toLowerCase().includes(clean)) ||
      null
    );
  };

  const parsedRows = [];

  for (let i = 1; i < rawLines.length; i++) {
    const cells = splitCsvLine(rawLines[i], delimiter);
    const lineNum = i + 1;

    const rawDate = colDate >= 0 ? cells[colDate] : '';
    const rawTime = colTime >= 0 ? cells[colTime] : '';
    const rawClinic = colClinic >= 0 ? cells[colClinic] : '';
    const rawDob = colDob >= 0 ? cells[colDob] : '';
    const rawPhone = colPhone >= 0 ? cells[colPhone] : '';
    const rawNotes = colNotes >= 0 ? cells[colNotes] : '';

    let lastName = colLast >= 0 ? (cells[colLast] || '').trim() : '';
    let firstName = colFirst >= 0 ? (cells[colFirst] || '').trim() : '';

    if ((!lastName || !firstName) && colFullName >= 0 && cells[colFullName]) {
      const parts = cells[colFullName].trim().split(/\s+/);
      if (parts.length >= 2) {
        lastName = parts[0];
        firstName = parts.slice(1).join(' ');
      } else if (parts.length === 1) {
        lastName = parts[0];
        firstName = '-';
      }
    }

    const parsedDate = parseFlexibleDate(rawDate);
    const parsedTime = parseFlexibleTime(rawTime) || '09:00';
    const parsedDob = parseFlexibleDate(rawDob);
    const matchedClinic = findMatchingClinic(rawClinic);

    const errors = [];
    const warnings = [];

    if (!parsedDate) {
      errors.push(`Data non valida ("${rawDate || 'vuota'}")`);
    } else {
      if (isGenoaHoliday(parsedDate.dateObj)) {
        errors.push('Festività nazionale o Santo Patrono di Genova (24 giugno)');
      }
      if (matchedClinic && !matchedClinic.open_days.includes(getIsoWeekday(parsedDate.dateObj))) {
        warnings.push('Giorno fuori apertura abituale ambulatorio');
      }
    }

    if (!matchedClinic) {
      errors.push(`Ambulatorio non riconosciuto ("${rawClinic || 'non indicato'}")`);
    }

    if (!lastName) {
      errors.push('Cognome paziente mancante');
    }

    parsedRows.push({
      lineNum,
      valid: errors.length === 0,
      errors,
      warnings,
      clinicId: matchedClinic?.id || null,
      clinicName: matchedClinic?.name || rawClinic || 'Non assegnato',
      appointmentDate: parsedDate?.iso || null,
      appointmentTime: parsedTime,
      lastName,
      firstName: firstName || '-',
      dob: parsedDob?.iso || null,
      phone: rawPhone.trim() || null,
      notes: rawNotes.trim() || 'Importato da agenda CSV',
    });
  }

  return { rows: parsedRows, error: null };
}
