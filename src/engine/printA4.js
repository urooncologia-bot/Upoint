import { formatDateIT } from './scheduling';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatLongDateIT(isoDate) {
  if (!isoDate) return '—';
  const d = new Date(`${String(isoDate).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return formatDateIT(isoDate);
  const raw = d.toLocaleDateString('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function openPrintWindow(title, bodyHtml) {
  if (typeof window === 'undefined') return;
  const win = window.open('', '_blank', 'width=900,height=960');
  if (!win) {
    window.alert('Abilita i popup per questo sito per aprire il foglio A4 di stampa.');
    return;
  }

  win.document.open();
  win.document.write(`<!doctype html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 15mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', Roboto, Arial, sans-serif;
      color: #111111;
      background: #ffffff;
      line-height: 1.45;
    }
    .sheet {
      width: 100%;
    }

    /* TOP BAR EDITORIALE */
    .topbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 10px;
      border-bottom: 2.5px solid #111111;
    }
    .topbar-subrule {
      height: 1px;
      background: #71717a;
      margin-top: 2px;
      margin-bottom: 16px;
    }
    .brand-wrap {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .u-badge {
      width: 30px;
      height: 30px;
      border-radius: 6px;
      background: #111111;
      color: #ffffff;
      font-weight: 900;
      font-size: 19px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      letter-spacing: -0.04em;
    }
    .brand-text {
      display: flex;
      flex-direction: column;
    }
    .brand-name {
      font-size: 20px;
      font-weight: 900;
      letter-spacing: -0.03em;
      line-height: 1;
    }
    .brand-name span {
      font-weight: 500;
      font-style: italic;
    }
    .brand-dept {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #3f3f46;
      margin-top: 3px;
    }
    .doc-meta-right {
      text-align: right;
    }
    .doc-meta-title {
      font-size: 13px;
      font-weight: 900;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #111111;
    }
    .doc-meta-sub {
      font-size: 11px;
      color: #52525b;
      margin-top: 2px;
    }

    /* PROMEMORIA PAZIENTE */
    .summary-frame {
      border: 2px solid #111111;
      padding: 3px;
      margin-bottom: 18px;
      background: #ffffff;
    }
    .summary-inner {
      border: 1px solid #52525b;
      padding: 16px 18px;
      background: #fafafa;
    }
    .field-kicker {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #52525b;
      margin-bottom: 2px;
    }
    .patient-hero {
      font-size: 22px;
      font-weight: 900;
      letter-spacing: -0.02em;
      color: #000000;
      line-height: 1.15;
    }
    .patient-dob {
      font-size: 12px;
      color: #3f3f46;
      margin-top: 3px;
    }
    .clinic-hero {
      font-size: 16px;
      font-weight: 800;
      color: #111111;
      margin-top: 12px;
      padding-top: 10px;
      border-top: 1px solid #d4d4d8;
    }
    .grid-2x2 {
      display: grid;
      grid-template-columns: 1.2fr 1fr;
      border: 1px solid #a1a1aa;
      background: #ffffff;
      margin-top: 14px;
    }
    .grid-cell {
      padding: 10px 12px;
    }
    .grid-cell:nth-child(1) {
      border-right: 1px solid #a1a1aa;
      border-bottom: 1px solid #a1a1aa;
    }
    .grid-cell:nth-child(2) {
      border-bottom: 1px solid #a1a1aa;
    }
    .grid-cell:nth-child(3) {
      border-right: 1px solid #a1a1aa;
    }
    .cell-val {
      font-size: 14.5px;
      font-weight: 800;
      color: #000000;
      margin-top: 2px;
    }
    .cell-val.mono {
      font-variant-numeric: tabular-nums;
      font-size: 16px;
    }
    .cell-hint {
      font-size: 10.5px;
      color: #52525b;
      margin-top: 2px;
    }

    .section-heading {
      font-size: 11.5px;
      font-weight: 900;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #111111;
      padding-bottom: 5px;
      border-bottom: 1.5px solid #111111;
      margin: 0 0 10px;
    }
    .checklist {
      list-style: none;
      margin: 0 0 16px;
      padding: 0;
    }
    .checklist li {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 6px 0;
      border-bottom: 1px solid #e4e4e7;
      font-size: 13px;
    }
    .checklist li:last-child {
      border-bottom: none;
    }
    .chk-box {
      font-family: monospace;
      font-weight: 900;
      font-size: 13px;
      color: #111111;
      flex-shrink: 0;
      margin-top: 1px;
    }

    .callout-gray {
      background: #f4f4f5;
      border: 1px solid #a1a1aa;
      border-left: 4px solid #111111;
      border-radius: 6px;
      padding: 11px 14px;
      margin-bottom: 14px;
      font-size: 12.5px;
    }
    .callout-title {
      font-size: 11px;
      font-weight: 900;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #111111;
      margin-bottom: 4px;
    }
    .callout-body {
      color: #18181b;
      white-space: pre-line;
      line-height: 1.5;
    }

    .contact-box {
      border: 1px dashed #52525b;
      border-radius: 6px;
      padding: 10px 14px;
      margin-bottom: 16px;
      font-size: 12px;
      background: #ffffff;
    }

    /* LISTA GIORNALIERA STANZA */
    .list-hero {
      text-align: center;
      margin-bottom: 12px;
    }
    .list-title {
      font-family: Georgia, 'Times New Roman', serif;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      margin: 0;
      color: #000000;
    }
    .list-sub {
      font-size: 13px;
      font-weight: 600;
      color: #27272a;
      margin-top: 3px;
    }
    .kpi-strip {
      display: flex;
      justify-content: center;
      gap: 10px;
      flex-wrap: wrap;
      margin: 10px 0 14px;
    }
    .kpi-pill {
      border: 1px solid #71717a;
      border-radius: 4px;
      padding: 4px 10px;
      font-size: 11.5px;
      background: #fafafa;
    }
    .kpi-pill strong {
      font-weight: 900;
      color: #000000;
    }

    table.agenda-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }
    table.agenda-table thead th {
      background: #e4e4e7;
      color: #111111;
      font-weight: 900;
      font-size: 10.5px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      padding: 7px 6px;
      border-top: 1.5px solid #111111;
      border-bottom: 1.5px solid #111111;
      text-align: left;
    }
    table.agenda-table tbody tr:nth-child(even) {
      background: #f4f4f5;
    }
    table.agenda-table tbody td {
      padding: 7px 6px;
      border-bottom: 1px solid #d4d4d8;
      vertical-align: middle;
    }
    .td-check {
      width: 28px;
      text-align: center;
      font-size: 14px;
      font-weight: 700;
    }
    .td-time {
      width: 50px;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      font-size: 12.5px;
    }
    .td-patient {
      font-weight: 800;
      font-size: 12.5px;
      color: #000000;
    }
    .td-dob {
      width: 82px;
      font-variant-numeric: tabular-nums;
      color: #27272a;
    }
    .badge-neg {
      display: inline-block;
      background: #18181b;
      color: #ffffff;
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.04em;
      padding: 1.5px 5px;
      border-radius: 3px;
      text-transform: uppercase;
      margin-right: 4px;
    }
    .badge-outline {
      display: inline-block;
      border: 1px solid #18181b;
      color: #18181b;
      font-size: 9.5px;
      font-weight: 800;
      padding: 1px 5px;
      border-radius: 3px;
      text-transform: uppercase;
      margin-right: 4px;
    }
    .sign-line {
      color: #71717a;
      font-family: monospace;
      font-size: 11px;
      white-space: nowrap;
    }

    .hand-notes-box {
      margin-top: 16px;
      border: 1px solid #a1a1aa;
      border-radius: 6px;
      padding: 10px 14px;
      background: #fafafa;
    }
    .hand-notes-title {
      font-size: 10.5px;
      font-weight: 900;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      margin-bottom: 8px;
    }
    .ruled-line {
      border-bottom: 1px dashed #a1a1aa;
      height: 20px;
    }

    .footer-bar {
      margin-top: 18px;
      padding-top: 8px;
      border-top: 1px solid #a1a1aa;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 10.5px;
      color: #52525b;
    }
  </style>
</head>
<body>
  <div class="sheet">
    ${bodyHtml}
  </div>
  <script>
    window.onload = function() {
      window.focus();
      window.print();
    };
  </script>
</body>
</html>`);
  win.document.close();
}

export function printPatientReminderA4({
  patientName,
  patientDob = '',
  clinicName,
  roomName = '',
  appointmentDateISO,
  appointmentTime,
  notes = '',
  patientInstructions = '',
  bookingContactInfo = '',
  departmentName = 'AOM LIGURIA — AMBULATORIO URO-ONCOLOGIA',
}) {
  const dateLong = formatLongDateIT(appointmentDateISO);
  const timeFormatted = String(appointmentTime || '').slice(0, 5);
  const printedAt = new Date().toLocaleDateString('it-IT');

  const rawLines = String(patientInstructions || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const checklistItems =
    rawLines.length > 0
      ? rawLines
      : [
          'Impegnativa del Medico Curante o Specialista (con codice prestazione appropriato)',
          'Tessera Sanitaria / Codice Fiscale (Carta Regionale dei Servizi)',
          'Documentazione clinica ed esami richiesti in visita (referti recenti, esami ematici, TC/RM)',
        ];

  const checklistHtml = checklistItems
    .map(
      (item) => `
        <li>
          <span class="chk-box">[ &nbsp; ]</span>
          <span>${escapeHtml(item)}</span>
        </li>
      `
    )
    .join('');

  const contactBlockHtml = bookingContactInfo
    ? `
      <div class="contact-box">
        <div class="callout-title">Per necessità di modifica o disdetta dell'appuntamento</div>
        <div class="callout-body">${escapeHtml(bookingContactInfo)}</div>
      </div>
    `
    : `
      <div class="contact-box">
        <strong>In caso di impossibilità a presentarsi</strong>, si prega di avvisare con almeno 48 ore di anticipo ai recapiti dedicati della segreteria ambulatoriale.
      </div>
    `;

  const html = `
    <div class="topbar">
      <div class="brand-wrap">
        <span class="u-badge">U</span>
        <div class="brand-text">
          <div class="brand-name">U<span>point</span></div>
          <div class="brand-dept">${escapeHtml(departmentName)}</div>
        </div>
      </div>
      <div class="doc-meta-right">
        <div class="doc-meta-title">Promemoria Appuntamento Paziente</div>
        <div class="doc-meta-sub">Conservare e presentare il giorno della visita</div>
      </div>
    </div>
    <div class="topbar-subrule"></div>

    <div class="summary-frame">
      <div class="summary-inner">
        <div class="field-kicker">Paziente</div>
        <div class="patient-hero">${escapeHtml(patientName || '—')}</div>
        ${
          patientDob
            ? `<div class="patient-dob">Nato/a il ${escapeHtml(formatDateIT(patientDob))}</div>`
            : ''
        }

        <div class="clinic-hero">
          <div class="field-kicker">Prestazione Programmata</div>
          ${escapeHtml(clinicName || 'Visita Specialistica')}
        </div>

        <div class="grid-2x2">
          <div class="grid-cell">
            <div class="field-kicker">Data</div>
            <div class="cell-val">${escapeHtml(dateLong)}</div>
          </div>
          <div class="grid-cell">
            <div class="field-kicker">Ora</div>
            <div class="cell-val mono">${escapeHtml(timeFormatted)}</div>
            <div class="cell-hint">Si prega di presentarsi 10 minuti prima</div>
          </div>
          <div class="grid-cell">
            <div class="field-kicker">Ambulatorio / Stanza</div>
            <div class="cell-val">${escapeHtml(roomName || 'Ambulatorio Specialistico')}</div>
          </div>
          <div class="grid-cell">
            <div class="field-kicker">Codice Prenotazione</div>
            <div class="cell-val mono">UP-${escapeHtml(String(appointmentDateISO || '').replace(/-/g, ''))}-${escapeHtml(timeFormatted.replace(':', ''))}</div>
          </div>
        </div>
      </div>
    </div>

    <h2 class="section-heading">Documenti ed indicazioni per la prestazione</h2>
    <ul class="checklist">
      ${checklistHtml}
    </ul>

    ${
      notes
        ? `<div class="callout-gray">
            <div class="callout-title">Note ed indicazioni specifiche del medico</div>
            <div class="callout-body">${escapeHtml(notes)}</div>
          </div>`
        : ''
    }

    ${contactBlockHtml}

    <div class="footer-bar">
      <span>Upoint — Sistema Informativo Ambulatoriale • Stampato il ${escapeHtml(printedAt)}</span>
      <span>Esibire questo promemoria all'accettazione</span>
    </div>
  `;

  openPrintWindow(`Promemoria_${patientName || 'Paziente'}`, html);
}

export function printRoomDayListA4({
  roomName,
  dateISO,
  appointments = [],
  departmentName = 'AOM LIGURIA — AMBULATORIO URO-ONCOLOGIA',
}) {
  const dateLong = formatLongDateIT(dateISO);
  const dateShort = formatDateIT(dateISO);
  const printedAt = new Date().toLocaleString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const extraCount = appointments.filter((a) => a.is_extra_slot).length;
  const missingImpCount = appointments.filter((a) => a.missing_impegnativa).length;

  const rowsHtml =
    appointments.length === 0
      ? `<tr><td colspan="6" style="text-align:center;padding:18px;color:#52525b;">Nessun paziente programmato in questa data.</td></tr>`
      : appointments
          .map((appt) => {
            const fullName = `${String(appt.patient_last_name || '').toUpperCase()} ${appt.patient_first_name || ''}`.trim();
            const dob = appt.patient_dob ? formatDateIT(appt.patient_dob) : '—';
            const clinic = appt.clinics?.name || '—';
            const badges = [
              appt.is_extra_slot ? '<span class="badge-neg">EXTRA</span>' : '',
              appt.missing_impegnativa ? '<span class="badge-outline">NO IMPEGNATIVA</span>' : '',
            ]
              .filter(Boolean)
              .join('');

            const noteText = appt.notes ? escapeHtml(appt.notes) : '';
            const notesCell = badges || noteText ? `${badges} ${noteText}`.trim() : '—';

            return `
              <tr>
                <td class="td-check">☐</td>
                <td class="td-time">${escapeHtml(String(appt.appointment_time || '').slice(0, 5))}</td>
                <td class="td-patient">${escapeHtml(fullName)}</td>
                <td class="td-dob">${escapeHtml(dob)}</td>
                <td>${escapeHtml(clinic)}</td>
                <td>${notesCell}</td>
                <td style="width:92px;"><span class="sign-line">[__________]</span></td>
              </tr>
            `;
          })
          .join('');

  const html = `
    <div class="topbar">
      <div class="brand-wrap">
        <span class="u-badge">U</span>
        <div class="brand-text">
          <div class="brand-name">U<span>point</span></div>
        </div>
      </div>
      <div class="doc-meta-right">
        <div class="doc-meta-title">${escapeHtml(departmentName)}</div>
      </div>
    </div>
    <div class="topbar-subrule"></div>

    <div class="list-hero">
      <h1 class="list-title">Elenco Pazienti Ambulatoriali</h1>
      <div class="list-sub">${escapeHtml(roomName)} &bull; ${escapeHtml(dateLong)}</div>
    </div>

    <div class="kpi-strip">
      <div class="kpi-pill">Totale Pazienti: <strong>${appointments.length}</strong></div>
      <div class="kpi-pill">Extra Slot: <strong>${extraCount}</strong></div>
      <div class="kpi-pill">Impegnative da verificare: <strong>${missingImpCount}</strong></div>
    </div>

    <table class="agenda-table">
      <thead>
        <tr>
          <th class="td-check">✓</th>
          <th style="width:50px;">Ora</th>
          <th>Paziente</th>
          <th style="width:82px;">Data Nascita</th>
          <th>Prestazione</th>
          <th>Note e Indicazioni Cliniche</th>
          <th style="width:92px;">Esito / Firma</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="hand-notes-box">
      <div class="hand-notes-title">Annotazioni di turno e note cliniche</div>
      <div class="ruled-line"></div>
      <div class="ruled-line"></div>
      <div class="ruled-line"></div>
    </div>

    <div class="footer-bar">
      <span>Generato da Upoint il ${escapeHtml(printedAt)} (${escapeHtml(dateShort)})</span>
      <span>Firma del Medico: _______________________________</span>
    </div>
  `;

  openPrintWindow(`Lista_${roomName}_${dateShort}`, html);
}
