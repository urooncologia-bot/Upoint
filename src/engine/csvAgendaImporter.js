import * as XLSX from 'xlsx';

function normalizeHeader(str) {
  return String(str || '')
    .replace(/^\uFEFF/, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function normalizeMatchText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseDateFlexible(rawVal) {
  if (!rawVal && rawVal !== 0) return null;

  // Numero seriale data Excel
  if (typeof rawVal === 'number' && rawVal > 20000 && rawVal < 90000) {
    const utcDays = Math.floor(rawVal - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      const yyyy = d.getUTCFullYear();
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(d.getUTCDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }
  }

  const s = String(rawVal).trim();
  if (!s) return null;

  // Estrae solo la parte data se presente "11/12/2026 08:00"
  const datePart = s.split(/\s+/)[0];

  // YYYY-MM-DD o YYYY/MM/DD
  const isoMatch = datePart.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // DD/MM/YYYY o DD-MM-YYYY o DD.MM.YYYY
  const itMatch = datePart.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (itMatch) {
    const [, d, m, y] = itMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  return null;
}

function parseTimeFlexible(rawVal) {
  if (!rawVal && rawVal !== 0) return null;

  // Frazione di giorno Excel (es. 0.33333 -> 08:00)
  if (typeof rawVal === 'number' && rawVal >= 0 && rawVal < 1) {
    const totalMinutes = Math.round(rawVal * 24 * 60);
    const hh = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
    const mm = String(totalMinutes % 60).padStart(2, '0');
    return `${hh}:${mm}:00`;
  }

  const s = String(rawVal).trim();
  if (!s) return null;

  // Cerca HH:MM o HH.MM ovunque nella stringa (anche dopo una data)
  const timeMatch = s.match(/(?:^|\s)(\d{1,2})[:.](\d{2})(?::(\d{2}))?$/);
  if (timeMatch) {
    const hh = String(Number(timeMatch[1])).padStart(2, '0');
    const mm = String(Number(timeMatch[2])).padStart(2, '0');
    if (Number(hh) <= 23 && Number(mm) <= 59) {
      return `${hh}:${mm}:00`;
    }
  }

  return null;
}

function resolveClinicMatch(rawClinicName, rawRoomName, activeClinics, fallbackClinicId) {
  const normClinic = normalizeMatchText(rawClinicName);
  const normRoom = normalizeMatchText(rawRoomName);

  // 1. Corrispondenza esatta sul nome della prestazione
  if (normClinic) {
    const exact = activeClinics.find((c) => normalizeMatchText(c.name) === normClinic);
    if (exact) return exact;
  }

  // 2. Corrispondenza specifica per tracciato AOM "VISITA UROLOGICA" -> "Prime Visite Urologiche"
  if (normClinic.includes('visita urologica') || normRoom.includes('vs06 019')) {
    const primeVisite = activeClinics.find((c) => {
      const cn = normalizeMatchText(c.name);
      return (
        cn.includes('prime visite') ||
        cn.includes('prima visita') ||
        cn.includes('visita urologica')
      );
    });
    if (primeVisite) return primeVisite;
  }

  // 3. Corrispondenza parziale sul nome prestazione o nome stanza
  if (normClinic) {
    const partial = activeClinics.find((c) => {
      const cn = normalizeMatchText(c.name);
      return cn.includes(normClinic) || normClinic.includes(cn);
    });
    if (partial) return partial;
  }

  if (normRoom) {
    const byRoom = activeClinics.find((c) => {
      const rn = normalizeMatchText(c.rooms?.name || '');
      return rn && (rn.includes(normRoom) || normRoom.includes(rn));
    });
    if (byRoom) return byRoom;
  }

  // 4. Fallback selezionato dall'utente
  if (fallbackClinicId) {
    return activeClinics.find((c) => c.id === fallbackClinicId) || null;
  }

  return null;
}

function splitCsvLine(line, delimiter) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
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

function normalizeMatrixRows(matrix, activeClinics, fallbackClinicId) {
  if (!matrix || matrix.length === 0) {
    return { rows: [], error: 'Il file selezionato è vuoto.' };
  }

  // Cerca la riga di intestazione nelle prime 10 righe (utile perché AOM ha titoli nelle prime righe)
  let headerRowIdx = -1;
  let colMap = {};

  for (let i = 0; i < Math.min(matrix.length, 10); i += 1) {
    const rowCells = (matrix[i] || []).map(normalizeHeader);
    const hasCognome = rowCells.some((h) => h === 'cognome' || h === 'paziente' || h === 'lastname');
    const hasData = rowCells.some(
      (h) => h === 'data' || h === 'dataorario' || h === 'date' || h === 'giorno'
    );
    if (hasCognome && hasData) {
      headerRowIdx = i;
      rowCells.forEach((h, idx) => {
        if (['data', 'date', 'giorno'].includes(h)) colMap.date = idx;
        if (['dataorario', 'dataora', 'datetime'].includes(h)) colMap.dateTime = idx;
        if (['ora', 'orario', 'time'].includes(h)) colMap.time = idx;
        if (['ambulatorio', 'prestazione', 'visita', 'attivita'].includes(h)) colMap.clinic = idx;
        if (['stanzaerogazione', 'stanza', 'ambulatorioerogante'].includes(h)) colMap.room = idx;
        if (['cognome', 'lastname'].includes(h)) colMap.lastName = idx;
        if (['nome', 'firstname'].includes(h)) colMap.firstName = idx;
        if (['datadinascita', 'datanascita', 'natoil', 'dob'].includes(h)) colMap.dob = idx;
        if (['telefono', 'cellulare', 'recapito', 'phone'].includes(h)) colMap.phone = idx;
        if (['note', 'annotazioni', 'indicazioni'].includes(h)) colMap.notes = idx;
        if (['codimpegnativa', 'impegnativa', 'ricetta'].includes(h)) colMap.impegnativa = idx;
        if (['progressivopresentaz', 'progressivo', 'numero', 'turno'].includes(h)) {
          colMap.progressivo = idx;
        }
        if (['appsospeso', 'sospeso'].includes(h)) colMap.suspended = idx;
        if (['codfiscale', 'codicefiscale', 'cf'].includes(h)) colMap.fiscalCode = idx;
        if (['nappunt', 'numeroappuntamento'].includes(h)) colMap.apptNum = idx;
      });
      break;
    }
  }

  if (headerRowIdx === -1) {
    return {
      rows: [],
      error:
        'Intestazioni non riconosciute. Assicurati di caricare un file .xls/.xlsx esportato da AOM oppure un CSV con colonne Data, Ora, Cognome, Nome.',
    };
  }

  const parsed = [];

  for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
    const cells = matrix[r] || [];
    const nonEmptyCount = cells.filter((c) => String(c ?? '').trim() !== '').length;
    if (nonEmptyCount === 0) continue;

    const rawLast = colMap.lastName !== undefined ? String(cells[colMap.lastName] ?? '').trim() : '';
    const rawFirst = colMap.firstName !== undefined ? String(cells[colMap.firstName] ?? '').trim() : '';

    // Salta eventuali righe di riepilogo/totale a fondo foglio Excel
    if (!rawLast && !rawFirst) continue;
    if (normalizeHeader(rawLast).startsWith('totale')) continue;

    const rawDateTime = colMap.dateTime !== undefined ? cells[colMap.dateTime] : '';
    const rawDate = colMap.date !== undefined ? cells[colMap.date] : rawDateTime;
    const rawTime = colMap.time !== undefined ? cells[colMap.time] : rawDateTime;

    const appointmentDate = parseDateFlexible(rawDate);
    const appointmentTime = parseTimeFlexible(rawTime) || '08:00:00';
    const dob = colMap.dob !== undefined ? parseDateFlexible(cells[colMap.dob]) : null;
    const phone = colMap.phone !== undefined ? String(cells[colMap.phone] ?? '').trim() || null : null;

    const rawClinic = colMap.clinic !== undefined ? String(cells[colMap.clinic] ?? '').trim() : '';
    const rawRoom = colMap.room !== undefined ? String(cells[colMap.room] ?? '').trim() : '';
    const matchedClinic = resolveClinicMatch(rawClinic, rawRoom, activeClinics, fallbackClinicId);

    const rawSuspended =
      colMap.suspended !== undefined ? String(cells[colMap.suspended] ?? '').trim().toUpperCase() : '';
    const isSuspended = rawSuspended === 'SI' || rawSuspended === 'SÌ' || rawSuspended === 'YES';

    const rawImp =
      colMap.impegnativa !== undefined ? String(cells[colMap.impegnativa] ?? '').trim() : null;
    const hasImpegnativaCol = colMap.impegnativa !== undefined;
    const missingImpegnativa = hasImpegnativaCol ? !rawImp : false;

    const rawProg =
      colMap.progressivo !== undefined ? parseInt(String(cells[colMap.progressivo] ?? '').trim(), 10) : NaN;
    const arrivalNumber = !Number.isNaN(rawProg) && rawProg > 0 ? rawProg : null;

    const noteParts = [];
    if (colMap.notes !== undefined && String(cells[colMap.notes] ?? '').trim()) {
      noteParts.push(String(cells[colMap.notes]).trim());
    }
    if (colMap.fiscalCode !== undefined && String(cells[colMap.fiscalCode] ?? '').trim()) {
      noteParts.push(`CF: ${String(cells[colMap.fiscalCode]).trim()}`);
    }
    if (rawImp) {
      noteParts.push(`Imp: ${rawImp}`);
    }

    const errors = [];
    const warnings = [];

    if (isSuspended) {
      errors.push('Appuntamento sospeso nel gestionale AOM (App. sospeso = SI)');
    }
    if (!appointmentDate) {
      errors.push('Data non valida o mancante');
    }
    if (!matchedClinic) {
      errors.push(
        `Prestazione "${rawClinic || 'non specificata'}" non trovata (seleziona un ambulatorio predefinito)`
      );
    }
    if (missingImpegnativa) {
      warnings.push('Codice impegnativa assente nel tracciato AOM (verrà segnata mancante)');
    }

    parsed.push({
      lineNum: r + 1,
      valid: errors.length === 0,
      errors,
      warnings,
      appointmentDate,
      appointmentTime,
      clinicId: matchedClinic?.id || null,
      clinicName: matchedClinic?.name || rawClinic || 'Non assegnata',
      lastName: rawLast.toUpperCase(),
      firstName: rawFirst || '-',
      dob,
      phone,
      notes: noteParts.join(' • ') || null,
      missingImpegnativa,
      arrivalNumber,
      visitStatus: arrivalNumber ? 'arrived' : 'expected',
    });
  }

  return { rows: parsed, error: null };
}

export function parseAgendaCsvText(text, activeClinics = [], fallbackClinicId = '') {
  const cleanText = String(text || '').replace(/^\uFEFF/, '');
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { rows: [], error: 'Il file CSV è vuoto.' };
  }

  const delimiter = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ',';
  const matrix = lines.map((line) => splitCsvLine(line, delimiter));
  return normalizeMatrixRows(matrix, activeClinics, fallbackClinicId);
}

export function parseAgendaWorkbookBuffer(arrayBuffer, activeClinics = [], fallbackClinicId = '') {
  try {
    const workbook = XLSX.read(arrayBuffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return { rows: [], error: 'Nessun foglio trovato nel file Excel.' };
    }
    const worksheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
    return normalizeMatrixRows(matrix, activeClinics, fallbackClinicId);
  } catch (err) {
    return {
      rows: [],
      error: `Impossibile leggere il file Excel (.xls/.xlsx): ${err?.message || 'formato non valido'}`,
    };
  }
}

export function buildSampleCsvContent(activeClinics = []) {
  const defaultClinicName = activeClinics[0]?.name || 'Prime Visite Urologiche';
  const header = 'Data;Ora;Ambulatorio;Cognome;Nome;DataNascita;Telefono;Note';
  const sampleRow = `16/12/2026;08:30;${defaultClinicName};ROSSI;Mario;15/05/1960;3331234567;Prima visita`;
  return `\uFEFF${header}\r\n${sampleRow}\r\n`;
}
