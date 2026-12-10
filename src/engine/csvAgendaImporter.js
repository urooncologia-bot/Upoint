import * as XLSX from 'xlsx';

const ITALIAN_MONTHS = {
  gennaio: '01',
  febbraio: '02',
  marzo: '03',
  aprile: '04',
  maggio: '05',
  giugno: '06',
  luglio: '07',
  agosto: '08',
  settembre: '09',
  ottobre: '10',
  novembre: '11',
  dicembre: '12',
};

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

  const datePart = s.split(/\s+/)[0];

  const isoMatch = datePart.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const itMatch = datePart.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (itMatch) {
    const [, d, m, y] = itMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  return null;
}

function parseItalianBannerDate(matrix, sheetName, fallbackYear) {
  // Cerca nelle prime 4 righe una stringa tipo "MARTEDÌ 01 DICEMBRE 2026"
  for (let r = 0; r < Math.min(matrix.length, 4); r += 1) {
    for (const cell of matrix[r] || []) {
      const txt = normalizeMatchText(cell);
      if (!txt) continue;
      const m = txt.match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
      if (m && ITALIAN_MONTHS[m[2]]) {
        const dd = m[1].padStart(2, '0');
        const mm = ITALIAN_MONTHS[m[2]];
        const yyyy = m[3];
        return `${yyyy}-${mm}-${dd}`;
      }
    }
  }

  // Fallback dal nome foglio tipo "01-12" o "01/12"
  const sm = String(sheetName || '').trim().match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?$/);
  if (sm) {
    const dd = sm[1].padStart(2, '0');
    const mm = sm[2].padStart(2, '0');
    const yr = sm[3]
      ? sm[3].length === 2
        ? `20${sm[3]}`
        : sm[3]
      : String(fallbackYear || new Date().getFullYear());
    return `${yr}-${mm}-${dd}`;
  }

  return null;
}

function parseTimeFlexible(rawVal) {
  if (!rawVal && rawVal !== 0) return null;

  if (typeof rawVal === 'number' && rawVal >= 0 && rawVal < 1) {
    const totalMinutes = Math.round(rawVal * 24 * 60);
    const hh = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
    const mm = String(totalMinutes % 60).padStart(2, '0');
    return `${hh}:${mm}:00`;
  }

  const s = String(rawVal).trim();
  if (!s) return null;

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

function extractColumnBaseKey(colHeader) {
  const clean = String(colHeader || '').trim().replace(/\s+/g, ' ');
  const m = clean.match(/^(AMB\s*(?:\d+|EMA|[A-Z]{2,5}))/i);
  if (m) return m[1].toUpperCase().replace(/\s+/g, ' ');
  return clean.toUpperCase();
}

function resolveClinicMatch(rawClinicName, rawRoomName, activeClinics, fallbackClinicId, columnMapping = {}) {
  const baseKey = extractColumnBaseKey(rawClinicName);
  if (baseKey && columnMapping[baseKey]) {
    const mapped = activeClinics.find((c) => c.id === columnMapping[baseKey]);
    if (mapped) return mapped;
  }

  const normClinic = normalizeMatchText(rawClinicName);
  const normRoom = normalizeMatchText(rawRoomName);

  if (normClinic) {
    const exact = activeClinics.find((c) => normalizeMatchText(c.name) === normClinic);
    if (exact) return exact;
  }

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

function parseGridPatientCell(rawText, defaultTime) {
  const original = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!original) return null;

  // Ignora segnaposto CUP / chiusure / note di blocco
  const upperCheck = original.toUpperCase();
  if (/^CUP(\s*\d+)?$/i.test(upperCheck) || upperCheck === 'CHIUSO' || upperCheck === 'LIBERO') {
    return null;
  }

  let working = original;
  const extractedNotes = [];
  let overrideTime = null;

  // Estrae eventuali orari indicati nella cella (es. "ore 9", "h11", "h 10.30")
  working = working.replace(/\b(?:ore|h)\s*(\d{1,2})(?:[:.](\d{2}))?\b/gi, (_, h, m) => {
    const hh = String(Number(h)).padStart(2, '0');
    const mm = m ? String(Number(m)).padStart(2, '0') : '00';
    if (Number(hh) <= 23 && Number(mm) <= 59) {
      overrideTime = `${hh}:${mm}:00`;
    }
    return ' ';
  });

  // Estrae annotazioni tra parentesi es. "(f)", "(F)", "(rinv )", "(CRO)", "(ma)"
  working = working.replace(/\(([^)]+)\)/g, (_, inside) => {
    const cleanInside = inside.trim();
    if (cleanInside) extractedNotes.push(cleanInside);
    return ' ';
  });

  // Estrae diciture cliniche ricorrenti come "1 vis", "I VIS", "controllo emo", "da refer"
  const clinicalPatterns = [
    /\b(?:1|I)\s*VIS(?:ITA)?\b/gi,
    /\bLLC\b/gi,
    /\bcontrollo\s+emo\b/gi,
    /\bda\s+refer(?:tare)?\b/gi,
  ];
  clinicalPatterns.forEach((rx) => {
    working = working.replace(rx, (match) => {
      extractedNotes.push(match.trim());
      return ' ';
    });
  });

  // Rimuove eventuali numeri isolati a fine stringa (es. "boschetti eleonora 9")
  working = working.replace(/\s+\d{1,2}$/, '').replace(/\s+/g, ' ').trim();
  if (!working || working === '?') return null;

  // Se la cella contiene due pazienti separati da "/" (es. "doria elio /Paolilla giulio")
  const subEntries = working
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);

  return subEntries.map((personStr) => {
    const cleanPerson = personStr.replace(/\?/g, '').trim();
    const tokens = cleanPerson.split(/\s+/).filter(Boolean);
    let lastName = cleanPerson;
    let firstName = '-';

    if (tokens.length >= 2) {
      // Se ci sono parole tutte in MAIUSCOLO all'inizio (es. "GULLOTTO MARIA ROSA" o "PARODI PIERLUIGI")
      const upperTokens = [];
      let idx = 0;
      while (idx < tokens.length && tokens[idx] === tokens[idx].toUpperCase() && /[A-ZÀÈÉÌÒÙ]/.test(tokens[idx])) {
        upperTokens.push(tokens[idx]);
        idx += 1;
      }

      if (upperTokens.length === 1 && tokens.length >= 2) {
        lastName = upperTokens[0];
        firstName = tokens.slice(1).join(' ');
      } else if (upperTokens.length >= 2 && idx === tokens.length) {
        // Tutto maiuscolo: prima parola = Cognome, resto = Nome
        lastName = tokens[0];
        firstName = tokens.slice(1).join(' ');
      } else {
        lastName = tokens[0];
        firstName = tokens.slice(1).join(' ');
      }
    }

    return {
      lastName: lastName.toUpperCase(),
      firstName,
      appointmentTime: overrideTime || defaultTime,
      notes: extractedNotes.join(' • ') || null,
    };
  });
}

function findGridHeaderRow(matrix) {
  for (let i = 0; i < Math.min(matrix.length, 10); i += 1) {
    const rowCells = matrix[i] || [];
    const firstNorm = normalizeHeader(rowCells[0]);
    if (firstNorm === 'orario' || firstNorm === 'ora') {
      const hasAmbCols = rowCells.slice(1).some((c) => String(c ?? '').trim() !== '');
      if (hasAmbCols) return i;
    }
  }
  return -1;
}

function parseMonthlyGridWorkbook(workbook, activeClinics, fallbackClinicId, options = {}) {
  const { selectedSheet = 'ALL', columnMapping = {} } = options;
  const yearMatch = String(options.fileName || '').match(/(20\d{2})/);
  const fallbackYear = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();

  const discoveredColumnsMap = new Map();
  const sheetNames = workbook.SheetNames || [];
  const allRows = [];
  let lineCounter = 0;

  for (const sName of sheetNames) {
    const ws = workbook.Sheets[sName];
    const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    const headerIdx = findGridHeaderRow(matrix);
    if (headerIdx === -1) continue;

    const headerRow = matrix[headerIdx] || [];
    const sheetDateISO = parseItalianBannerDate(matrix, sName, fallbackYear);

    // Registra tutte le colonne ambulatoriali presenti nel foglio
    for (let c = 1; c < headerRow.length; c += 1) {
      const rawColHeader = String(headerRow[c] ?? '').trim();
      if (!rawColHeader) continue;
      const baseKey = extractColumnBaseKey(rawColHeader);
      if (!discoveredColumnsMap.has(baseKey)) {
        const autoClinic = resolveClinicMatch(rawColHeader, rawColHeader, activeClinics, '');
        discoveredColumnsMap.set(baseKey, {
          key: baseKey,
          sampleLabel: rawColHeader.replace(/\s+/g, ' '),
          autoClinicId: autoClinic?.id || '',
        });
      }
    }

    if (selectedSheet !== 'ALL' && sName !== selectedSheet) continue;

    // Estrae eventuali note/consegne a fondo foglio
    let doctorInfo = '';
    for (let r = 0; r < headerIdx; r += 1) {
      const rowTxt = (matrix[r] || []).map((x) => String(x ?? '').trim()).filter(Boolean).join(' ');
      if (rowTxt.toLowerCase().includes('medico di dh')) {
        doctorInfo = rowTxt;
      }
    }

    for (let r = headerIdx + 1; r < matrix.length; r += 1) {
      const row = matrix[r] || [];
      const firstCellNorm = normalizeHeader(row[0]);
      if (firstCellNorm.startsWith('note')) break;

      const slotTime = parseTimeFlexible(row[0]);
      if (!slotTime) continue;

      for (let c = 1; c < headerRow.length; c += 1) {
        const rawColHeader = String(headerRow[c] ?? '').trim();
        if (!rawColHeader) continue;

        const cellVal = String(row[c] ?? '').trim();
        if (!cellVal) continue;

        const parsedPeople = parseGridPatientCell(cellVal, slotTime);
        if (!parsedPeople || parsedPeople.length === 0) continue;

        const matchedClinic = resolveClinicMatch(
          rawColHeader,
          rawColHeader,
          activeClinics,
          fallbackClinicId,
          columnMapping
        );

        const colCleanLabel = rawColHeader.replace(/\s+/g, ' ');

        for (const person of parsedPeople) {
          lineCounter += 1;
          const errors = [];
          if (!sheetDateISO) {
            errors.push(`Data non riconosciuta nel foglio "${sName}"`);
          }
          if (!matchedClinic) {
            errors.push(
              `Colonna "${colCleanLabel}" non associata (mappala qui sopra o scegli un ambulatorio predefinito)`
            );
          }

          const noteParts = [`Foglio ${sName} • ${colCleanLabel}`];
          if (person.notes) noteParts.push(person.notes);
          if (doctorInfo && doctorInfo.length > 22) noteParts.push(doctorInfo);

          allRows.push({
            lineNum: lineCounter,
            sheetName: sName,
            columnKey: extractColumnBaseKey(rawColHeader),
            valid: errors.length === 0,
            errors,
            warnings: [],
            appointmentDate: sheetDateISO,
            appointmentTime: person.appointmentTime,
            clinicId: matchedClinic?.id || null,
            clinicName: matchedClinic?.name || colCleanLabel,
            lastName: person.lastName,
            firstName: person.firstName,
            dob: null,
            phone: null,
            notes: noteParts.join(' • '),
            missingImpegnativa: false,
            arrivalNumber: null,
            visitStatus: 'expected',
          });
        }
      }
    }
  }

  return {
    rows: allRows,
    error: allRows.length === 0 ? 'Nessun paziente trovato nei fogli selezionati.' : null,
    isMonthlyGrid: true,
    sheetNames,
    discoveredColumns: Array.from(discoveredColumnsMap.values()),
  };
}

function normalizeMatrixRows(matrix, activeClinics, fallbackClinicId) {
  if (!matrix || matrix.length === 0) {
    return { rows: [], error: 'Il file selezionato è vuoto.' };
  }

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
        'Intestazioni non riconosciute. Carica un file .xls/.xlsx esportato da AOM, il planning mensile ambulatori oppure un CSV con colonne Data, Ora, Cognome, Nome.',
    };
  }

  const parsed = [];

  for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
    const cells = matrix[r] || [];
    const nonEmptyCount = cells.filter((c) => String(c ?? '').trim() !== '').length;
    if (nonEmptyCount === 0) continue;

    const rawLast = colMap.lastName !== undefined ? String(cells[colMap.lastName] ?? '').trim() : '';
    const rawFirst = colMap.firstName !== undefined ? String(cells[colMap.firstName] ?? '').trim() : '';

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

  return { rows: parsed, error: null, isMonthlyGrid: false, sheetNames: [], discoveredColumns: [] };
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

export function parseAgendaWorkbookBuffer(
  arrayBuffer,
  activeClinics = [],
  fallbackClinicId = '',
  options = {}
) {
  try {
    const workbook = XLSX.read(arrayBuffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return { rows: [], error: 'Nessun foglio trovato nel file Excel.' };
    }
    const firstSheet = workbook.Sheets[firstSheetName];
    const firstMatrix = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });

    // Rileva se è un planning mensile a griglia oraria (colonna "Orario" + colonne AMB...)
    if (findGridHeaderRow(firstMatrix) !== -1) {
      return parseMonthlyGridWorkbook(workbook, activeClinics, fallbackClinicId, options);
    }

    return normalizeMatrixRows(firstMatrix, activeClinics, fallbackClinicId);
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
