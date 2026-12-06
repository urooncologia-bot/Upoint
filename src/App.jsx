import { useEffect, useMemo, useState } from 'react';
import './styles/theme.css';
import Header from './components/Header';
import BookingForm from './components/BookingForm';
import MonthlyCalendar from './components/MonthlyCalendar';
import { PATHWAYS } from './engine/pathwaysConfig';
import { getFollowupWindow } from './engine/followupWindow';
import { fetchActiveAppointments, createAppointment, supabase } from './services/supabaseClient';

const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  birthDate: '',
  pathwayId: '',
  presetId: '',
};

export default function App() {
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [appointments, setAppointments] = useState([]);
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAppointments = async () => {
    try {
      const list = await fetchActiveAppointments();
      setAppointments(list);
    } catch (err) {
      setFeedback(`Errore caricamento agenda: ${err.message}`);
    }
  };

  useEffect(() => {
    loadAppointments();
  }, []);

  const selectedPathway = formData.pathwayId ? PATHWAYS[formData.pathwayId] : null;

  const windowRange = useMemo(() => {
    if (!formData.presetId) return null;
    return getFollowupWindow(formData.presetId, new Date());
  }, [formData.presetId]);

  const handleConfirmSlot = async ({ date, slot, isForced24h }) => {
    const fullName = `${formData.firstName.trim()} ${formData.lastName.trim()}`.trim();
    if (!fullName) {
      setFeedback('Inserisci nome e cognome del paziente prima di confermare.');
      return;
    }

    setSaving(true);
    setFeedback('');

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Sessione non attiva: effettua il login.');

      await createAppointment({
        pathway: selectedPathway,
        patientName: fullName,
        birthDate: formData.birthDate,
        slot,
        date,
        isForced24h,
        userId: user.id,
      });

      const dayLabel = date.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
      const timeLabel = slot ? `ore ${slot.label}` : 'slot extra 24h';

      // Pulizia immediata dei dati paziente dallo schermo del medico
      setFormData(EMPTY_FORM);
      setFeedback(`Prenotato: ${selectedPathway.name} — ${dayLabel} (${timeLabel})`);
      await loadAppointments();
    } catch (err) {
      setFeedback(`Errore salvataggio: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: '480px', margin: '0 auto', minHeight: '100vh' }}>
      <Header role="medico" />

      {feedback && (
        <div style={{
          margin: '12px 16px 0',
          padding: '10px 12px',
          borderRadius: '8px',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          fontSize: '14px',
        }}>
          {feedback}
        </div>
      )}

      <BookingForm formData={formData} onChange={setFormData} />

      {selectedPathway && windowRange && !saving && (
        <MonthlyCalendar
          key={`${formData.pathwayId}-${formData.presetId}`}
          pathway={selectedPathway}
          windowRange={windowRange}
          existingAppointments={appointments}
          onConfirmSlot={handleConfirmSlot}
        />
      )}
    </div>
  );
}
