import React, { useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { formatDateISO, formatDateIT } from '../engine/scheduling';
import {
  buildSampleCsvContent,
  parseAgendaCsvText,
  parseAgendaWorkbookBuffer,
} from '../engine/csvAgendaImporter';

const MASTER_ROLES = ['CEO', 'Admin', 'Medico Master', 'Infermiere Master'];

function escapeCsvCell(value) {
  const str = String(value ?? '').replace(/\r?\n/g, ' ').trim();
  if (str.includes(';') || str.includes('"')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function AgendaCsvImport({
  clinics = [],
  profile,
  departmentName = 'Reparto',
  onImported,
  onClose,
}) {
  const canImportCsv = MASTER_ROLES.includes(profile?.role);
  const activeClinics = clinics.filter((c) => c.active);

  // Se esiste una prestazione "Prime Visite" o "Solo CUP", la propone già come predefinita
  const defaultCupClinic =
    activeClinics.find(
      (c) =>
        c.cup_only_import ||
        c.name.toLowerCase().includes('prime visite') ||
        c.name.toLowerCase().includes('prima visita')
    ) || activeClinics[0];

  const [fallbackClinicId, setFallbackClinicId] = useState(defaultCupClinic?.id || '');
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState([]);
  const [parseError, setParseError] = useState('');
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  if (!canImportCsv) {
    return (
      <div className="up-card">
        <div className="up-alert error">
          Accesso negato: l&apos;importazione ed esportazione massiva di agende è riservata esclusivamente agli utenti Master (Admin, Medico Master, Infermiere Master).
        </div>
      </div>
    );
  }

  function handleDownloadTemplate() {
    const csvContent = buildSampleCsvContent(activeClinics);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'modello_importazione_agenda_upoint.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function handleExportBackupCsv() {
    if (!canImportCsv) return;
    setExporting(true);
    setParseError('');

    const clinicIds = clinics.map((c) => c.id);
    if (clinicIds.length === 0) {
      setExporting(false);
      setParseError('Nessun ambulatorio trovato nel reparto attivo da esportare.');
      return;
    }

    const { data, error } = await supabase
      .from('appointments')
      .select('*, clinics(name)')
      .in('clinic_id', clinicIds)
      .order('appointment_date', { ascending: true })
      .order('appointment_time', { ascending: true });

    if (error) {
      setExporting(false);
      setParseError(`Errore durante l'esportazione: ${error.message}`);
      return;
    }

    const header = [
      'Data',
      'Ora',
      'Ambulatorio',
      'Cognome',
      'Nome',
      'DataNascita',
      'Telefono',
      'Note',
      'StatoVisita',
      'Esito',
      'ExtraSlot',
      'SchedulatoCUP',
    ].join(';');

    const statusLabels = {
      expected: 'Atteso',
      arrived: 'Arrivato in sala',
      in_visit: 'In visita',
      completed: 'Conclusa',
      no_show: 'Assente (No-show)',
    };

    const lines = (data || []).map((row) =>
      [
        escapeCsvCell(row.appointment_date ? formatDateIT(row.appointment_date) : ''),
        escapeCsvCell(String(row.appointment_time || '').slice(0, 5)),
        escapeCsvCell(row.clinics?.name || ''),
        escapeCsvCell(row.patient_last_name || ''),
        escapeCsvCell(row.patient_first_name || ''),
        escapeCsvCell(row.patient_dob ? formatDateIT(row.patient_dob) : ''),
        escapeCsvCell(row.patient_phone || ''),
        escapeCsvCell(row.notes || ''),
        escapeCsvCell(statusLabels[row.visit_status] || row.visit_status || 'Atteso'),
        escapeCsvCell(row.visit_outcome || ''),
        escapeCsvCell(row.is_extra_slot ? 'SI' : 'NO'),
        escapeCsvCell(row.scheduled ? 'SI' : 'NO'),
      ].join(';')
    );

    const csvContent = '\uFEFF' + [header, ...lines].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeDept = String(departmentName || 'reparto')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_');
    const todayTag = formatDateISO(new Date());

    link.href = url;
    link.setAttribute('download', `backup_agenda_${safeDept}_${todayTag}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setExporting(false);
  }

  function handleFileSelected(e) {
    const file = e.target.files?.[0];
    setImportResult(null);
    setParseError('');
    setParsedRows([]);

    if (!file) {
      setFileName('');
      return;
    }

    setFileName(file.name);
    const lowerName = file.name.toLowerCase();
    const isExcel = lowerName.endsWith('.xls') || lowerName.endsWith('.xlsx');

    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result;
      const { rows, error } = isExcel
        ? parseAgendaWorkbookBuffer(result, activeClinics, fallbackClinicId)
        : parseAgendaCsvText(result || '', activeClinics, fallbackClinicId);

      if (error) {
        setParseError(error);
      } else {
        setParsedRows(rows);
      }
    };
    reader.onerror = () => {
      setParseError('Impossibile leggere il file selezionato.');
    };

    if (isExcel) {
      reader.readAsArrayBuffer(file);
    } else {
      reader.readAsText(file, 'UTF-8');
    }
  }

  const validRows = parsedRows.filter((r) => r.valid);
  const invalidRows = parsedRows.filter((r) => !r.valid);

  async function handleConfirmImport() {
    if (!canImportCsv || validRows.length === 0) return;
    setImporting(true);
    setParseError('');

    const payloads = validRows.map((r) => ({
      clinic_id: r.clinicId,
      appointment_date: r.appointmentDate,
      appointment_time: r.appointmentTime,
      patient_first_name: r.firstName,
      patient_last_name: r.lastName,
      patient_dob: r.dob,
      patient_phone: r.phone,
      priority_code: 'custom',
      is_extra_slot: false,
      scheduled: true,
      missing_impegnativa: Boolean(r.missingImpegnativa),
      arrival_number: r.arrivalNumber || null,
      visit_status: r.visitStatus || 'expected',
      notes: r.notes,
      created_by: profile.id,
    }));

    const chunkSize = 100;
    let insertedCount = 0;

    for (let i = 0; i < payloads.length; i += chunkSize) {
      const batch = payloads.slice(i, i + chunkSize);
      const { error } = await supabase.from('appointments').insert(batch);
      if (error) {
        setImporting(false);
        setParseError(
          `Errore durante il salvataggio (importati ${insertedCount} su ${payloads.length}): ${error.message}`
        );
        return;
      }
      insertedCount += batch.length;
    }

    setImporting(false);
    setImportResult({
      imported: insertedCount,
      skipped: invalidRows.length,
    });
    if (onImported) await onImported();
  }

  return (
    <div>
      <div className="up-card" style={{ borderColor: 'rgba(250, 204, 21, 0.35)' }}>
        <div className="patient-header" style={{ marginBottom: 10 }}>
          <div>
            <h3 style={{ margin: 0 }}>Importazione Excel AOM (.XLS / .XLSX) &amp; CSV — {departmentName}</h3>
            <div className="up-muted" style={{ fontSize: 12 }}>
              Carica direttamente il file <code>PdlElenco-*.xls</code> esportato dal gestionale AOM oppure un file CSV.
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              className="up-btn outline"
              style={{ padding: '6px 12px' }}
              onClick={onClose}
            >
              Chiudi
            </button>
          )}
        </div>

        <div
          style={{
            padding: 12,
            borderRadius: 12,
            background: '#18181d',
            border: '1px solid #27272a',
            marginBottom: 14,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ fontSize: 13 }}>
            <strong>1. Tracciati supportati</strong>
            <div className="up-muted" style={{ fontSize: 12 }}>
              • File Excel <strong>.xls / .xlsx</strong> del gestionale AOM (<code>ListaPrenotatiExcel</code>)
              <br />
              • File <strong>.csv</strong> standard (<code>Data; Ora; Ambulatorio; Cognome; Nome...</code>)
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="up-btn gold"
              style={{ fontSize: 12, padding: '7px 12px' }}
              disabled={exporting}
              onClick={handleExportBackupCsv}
            >
              {exporting ? 'Esportazione...' : '⬇ Esporta Backup CSV Agenda'}
            </button>

            <button
              type="button"
              className="up-btn outline"
              style={{ fontSize: 12, padding: '7px 12px' }}
              onClick={handleDownloadTemplate}
            >
              ⬇ Scarica Modello CSV
            </button>
          </div>
        </div>

        <div className="up-form">
          <label className="up-label">
            Ambulatorio di destinazione predefinito (usato se non riconosciuto automaticamente)
            <select
              className="up-select"
              value={fallbackClinicId}
              onChange={(e) => setFallbackClinicId(e.target.value)}
            >
              <option value="">— Riconoscimento automatico dal file —</option>
              {activeClinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.cup_only_import ? '(Solo CUP / Import)' : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="up-label">
            2. Seleziona il file Excel (.xls / .xlsx) o .CSV dal computer
            <input
              type="file"
              accept=".xls,.xlsx,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              className="up-input"
              style={{ paddingTop: 9 }}
              onChange={handleFileSelected}
            />
          </label>
        </div>

        {parseError && (
          <div className="up-alert error" style={{ marginTop: 10 }}>
            {parseError}
          </div>
        )}

        {importResult && (
          <div
            className="up-alert success"
            style={{
              marginTop: 12,
              border: '1px solid rgba(34, 197, 94, 0.5)',
            }}
          >
            <strong>✓ Importazione completata con successo!</strong> Inseriti{' '}
            <strong>{importResult.imported}</strong> pazienti in agenda
            {importResult.skipped > 0
              ? ` (${importResult.skipped} righe sospese o non valide sono state escluse).`
              : '.'}
          </div>
        )}
      </div>

      {parsedRows.length > 0 && !importResult && (
        <div className="up-card">
          <div className="patient-header" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <div>
              <h3 style={{ margin: 0 }}>
                Anteprima controllo ({fileName})
              </h3>
              <div className="up-muted" style={{ fontSize: 12 }}>
                Righe pronte: <strong style={{ color: '#86efac' }}>{validRows.length}</strong> •{' '}
                Righe escluse / sospese:{' '}
                <strong style={{ color: invalidRows.length > 0 ? '#fca5a5' : '#a1a1aa' }}>
                  {invalidRows.length}
                </strong>
              </div>
            </div>

            <button
              type="button"
              className="up-btn primary"
              disabled={validRows.length === 0 || importing}
              onClick={handleConfirmImport}
            >
              {importing
                ? 'Importazione in corso...'
                : `✓ Conferma e Importa ${validRows.length} Pazienti`}
            </button>
          </div>

          <div style={{ maxHeight: 400, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {parsedRows.map((row) => (
              <div
                key={row.lineNum}
                style={{
                  padding: '8px 12px',
                  borderRadius: 10,
                  background: row.valid ? '#18181d' : 'rgba(127, 29, 29, 0.25)',
                  border: row.valid
                    ? '1px solid #27272a'
                    : '1px solid rgba(248, 113, 113, 0.45)',
                  fontSize: 13,
                }}
              >
                <div className="patient-header">
                  <div>
                    <span className="up-muted" style={{ marginRight: 8 }}>
                      Riga {row.lineNum}:
                    </span>
                    <strong>
                      {row.lastName || '—'} {row.firstName !== '-' ? row.firstName : ''}
                    </strong>{' '}
                    • <span>{row.clinicName}</span> •{' '}
                    <span style={{ color: '#facc15' }}>
                      {row.appointmentDate ? formatDateIT(row.appointmentDate) : 'Data errata'}{' '}
                      ({row.appointmentTime.slice(0, 5)})
                    </span>
                  </div>
                  <span className={`tag ${row.valid ? 'done' : 'extra'}`}>
                    {row.valid ? 'Pronta' : 'Esclusa'}
                  </span>
                </div>

                {row.errors.length > 0 && (
                  <div style={{ color: '#fca5a5', fontSize: 12, marginTop: 4 }}>
                    Motivo esclusione: {row.errors.join(' • ')}
                  </div>
                )}

                {row.valid && row.warnings.length > 0 && (
                  <div style={{ color: '#fde047', fontSize: 12, marginTop: 4 }}>
                    Avviso: {row.warnings.join(' • ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
