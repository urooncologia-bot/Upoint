import { formatDateIT } from './scheduling';

function openPrintWindow(title, bodyHtml) {
  if (typeof window === 'undefined') return;
  const win = window.open('', '_blank', 'width=860,height=920');
  if (!win) {
    window.alert('Abilita i popup per questo sito per aprire il foglio A4 di stampa.');
    return;
  }

  win.document.open();
  win.document.write(`<!doctype html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <title>${title}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 18mm 16mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
      color: #111827;
      background: #ffffff;
      line-height: 1.45;
    }
    .sheet {
      max-width: 100%;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2.5px solid #111827;
      padding-bottom: 10px;
      margin-bottom: 20px;
    }
    .brand {
      font-size: 24px;
      font-weight: 900;
      letter-spacing: -0.02em;
    }
    .brand span {
      font-style: italic;
      font-weight: 600;
    }
    .sub-header {
      font-size: 12px;
      color: #4b5563;
      text-align: right;
    }
    .doc-title {
      font-size: 18px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin: 0 0 14px;
    }
    .box {
      border: 1.5px solid #111827;
      border-radius: 10px;
      padding: 16px 18px;
      margin-bottom: 18px;
      background: #f9fafb;
    }
    .row {
      display: flex;
      justify-content: space-between;
      padding: 7px 0;
      border-bottom: 1px solid #e5e7eb;
      font-size: 14px;
    }
    .row:last-child {
      border-bottom: none;
    }
    .label {
      color: #4b5563;
      font-weight: 600;
    }
    .value {
      font-weight: 800;
      text-align: right;
    }
    .highlight {
      font-size: 17px;
      color: #000000;
    }
    .notes-box {
      border: 1px dashed #6b7280;
      border-radius: 8px;
      padding: 12px 14px;
      margin-bottom: 18px;
      font-size: 13px;
    }
    .footer {
      margin-top: 28px;
      padding-top: 10px;
      border-top: 1px solid #d1d5db;
      font-size: 11px;
      color: #6b7280;
      display: flex;
      justify-content: space-between;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }
    th, td {
      border: 1px solid #9ca3af;
      padding: 7px 8px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #f3f4f6;
      font-weight: 800;
      text-transform: uppercase;
      font-size: 11px;
    }
    .check-cell {
      width: 34px;
      text-align: center;
      font-weight: 700;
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
  departmentName = 'Ambulatorio Specialistico',
}) {
  const dateFormatted = formatDateIT(appointmentDateISO);
  const timeFormatted = String(appointmentTime || '').slice(0, 5);
  const printedAt = new Date().toLocaleDateString('it-IT');

  const html = `
    <div class="header">
      <div class="brand">U<span>point</span></div>
      <div class="sub-header">
        <strong>${departmentName}</strong><br/>
        Promemoria Appuntamento (Formato A4)
      </div>
    </div>

    <h1 class="doc-title">Promemoria Prenotazione Visita / Esame</h1>

    <div class="box">
      <div class="row">
        <span class="label">Paziente</span>
        <span class="value highlight">${patientName || '—'}</span>
      </div>
      ${
        patientDob
          ? `<div class="row">
              <span class="label">Data di nascita</span>
              <span class="value">${formatDateIT(patientDob)}</span>
            </div>`
          : ''
      }
      <div class="row">
        <span class="label">Prestazione / Ambulatorio</span>
        <span class="value">${clinicName || 'Visita Specialistica'}</span>
      </div>
      ${
        roomName
          ? `<div class="row">
              <span class="label">Stanza / Sede</span>
              <span class="value">${roomName}</span>
            </div>`
          : ''
      }
      <div class="row">
        <span class="label">Data Appuntamento</span>
        <span class="value highlight">${dateFormatted}</span>
      </div>
      <div class="row">
        <span class="label">Orario</span>
        <span class="value highlight">${timeFormatted}</span>
      </div>
    </div>

    <div class="notes-box">
      <strong>Indicazioni / Esami da portare:</strong><br/>
      ${notes ? notes : 'Presentarsi 15 minuti prima con tessera sanitaria, impegnativa medica ed eventuale documentazione clinica precedente.'}
    </div>

    <div class="footer">
      <span>Stampato il ${printedAt}</span>
      <span>Conservare questo promemoria ed esibirlo all'accettazione</span>
    </div>
  `;

  openPrintWindow(`Promemoria_${patientName || 'Paziente'}`, html);
}

export function printRoomDayListA4({
  roomName,
  dateISO,
  appointments = [],
}) {
  const dateFormatted = formatDateIT(dateISO);
  const printedAt = new Date().toLocaleString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const rowsHtml =
    appointments.length === 0
      ? `<tr><td colspan="6" style="text-align:center;padding:16px;">Nessun paziente programmato in questa data.</td></tr>`
      : appointments
          .map((appt, idx) => {
            const fullName = `${appt.patient_last_name || ''} ${appt.patient_first_name || ''}`.trim();
            const dob = appt.patient_dob ? formatDateIT(appt.patient_dob) : '—';
            const clinic = appt.clinics?.name || '—';
            const flags = [
              appt.is_extra_slot ? 'EXTRA' : '',
              appt.missing_impegnativa ? 'No imp.' : '',
              appt.notes || '',
            ]
              .filter(Boolean)
              .join(' • ');

            return `
              <tr>
                <td class="check-cell">☐</td>
                <td><strong>${String(appt.appointment_time || '').slice(0, 5)}</strong></td>
                <td><strong>${idx + 1}. ${fullName}</strong></td>
                <td>${dob}</td>
                <td>${clinic}</td>
                <td>${flags || '—'}</td>
              </tr>
            `;
          })
          .join('');

  const html = `
    <div class="header">
      <div class="brand">U<span>point</span></div>
      <div class="sub-header">
        <strong>${roomName}</strong><br/>
        Data: <strong>${dateFormatted}</strong> • Totale: <strong>${appointments.length}</strong> pazienti
      </div>
    </div>

    <h1 class="doc-title">Lista Giornaliera Pazienti — ${roomName}</h1>

    <table>
      <thead>
        <tr>
          <th class="check-cell">Ok</th>
          <th style="width:56px;">Ora</th>
          <th>Paziente (Cognome e Nome)</th>
          <th style="width:92px;">Data Nascita</th>
          <th>Prestazione</th>
          <th>Note / Segnalazioni</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="footer">
      <span>Generato da Upoint il ${printedAt}</span>
      <span>Uso interno ambulatoriale — Riservato</span>
    </div>
  `;

  openPrintWindow(`Lista_${roomName}_${dateFormatted}`, html);
}
