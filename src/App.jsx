import { useEffect, useMemo, useState } from 'react';
import './styles/theme.css';
import Header from './components/Header';
import Login from './components/Login';
import DoctorReminders from './components/DoctorReminders';
import BookingForm from './components/BookingForm';
import MonthlyCalendar from './components/MonthlyCalendar';
import AgendaView from './components/AgendaView';
import { PATHWAYS } from './engine/pathwaysConfig';
import { getFollowupWindow } from './engine/followupWindow';
import { getPermissions } from './engine/permissions';
import { getCurrentSessionProfile, logout } from './services/authService';
import {
  fetchActiveAppointments,
  fetchDoctorReminders,
  createAppointment,
  toggleMissingRequest,
  toggleScheduled,
  deleteAppointment,
} from './services/supabaseClient';

const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  birthDate: '',
  pathwayId: '',
  presetId: '',
};

export default function App() {
  const [profile, setProfile] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState('book');

  const [formData, setFormData] = useState(EMPTY_FORM);
  const [appointments, setAppointments] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);

  const permissions = useMemo(() => getPermissions(profile), [profile]);

  const loadData = async (currentProfile) => {
    if (!currentProfile) return;
    try {
      const [list, doctorReminders] = await Promise.all([
        fetchActiveAppointments(),
        currentProfile.role === 'medico'
          ? fetchDoctorReminders(currentProfile.id)
          : Promise.resolve([]),
      ]);
      setAppointments(list);
      setReminders(doctorReminders);
    } catch (err) {
      setFeedback(`Errore caricamento dati: ${err.message}`);
    }
  };

  useEffect(() => {
    getCurrentSessionProfile()
      .then((userProfile) => {
        if (userProfile) {
          setProfile(userProfile);
          setActiveTab(getPermissions(userProfile).defaultTab);
          loadData(userProfile);
        }
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  const handleLoginSuccess = (userProfile) => {
    setProfile(userProfile);
    setActiveTab(getPermissions(userProfile).defaultTab);
    setFeedback('');
    loadData(userProfile);
  };

  const handleLogout = async () => {
    await logout();
    setProfile(null);
    setAppointments([]);
    setReminders([]);
    setFormData(EMPTY_FORM);
    setFeedback('');
  };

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
      await createAppointment({
        pathway: selectedPathway,
        patientName: fullName,
        birthDate: formData.birthDate,
        slot,
        date,
        isForced24h,
        userId: profile.id,
      });

      const dayLabel = date.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
      const timeLabel = slot ? `ore ${slot.label}` : 'slot extra 24h';

      setFormData(EMPTY_FORM);
      setFeedback(`Prenotato: ${selectedPathway.name} — ${dayLabel} (${timeLabel})`);
      await loadData(profile);
    } catch (err) {
      setFeedback(`Errore salvataggio: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleMissing = async (id, isMissing, note) => {
    try {
      await toggleMissingRequest(id, isMissing, note);
      await loadData(profile);
    } catch (err) {
      setFeedback(`Errore segnalazione: ${err.message}`);
    }
  };

  const handleToggleScheduled = async (id, isScheduled) => {
    try {
      await toggleScheduled(id, isScheduled);
      await loadData(profile);
    } catch (err) {
      setFeedback(`Errore aggiornamento stato: ${err.message}`);
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteAppointment(id);
      setFeedback('Appuntamento eliminato.');
      await loadData(profile);
    } catch (err) {
      setFeedback(`Errore eliminazione: ${err.message}`);
    }
  };

  if (checkingAuth) {
    return (
      <div style={{ maxWidth: '480px', margin: '60px auto', textAlign: 'center' }}>
        Caricamento...
      </div>
    );
  }

  if (!profile) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div style={{ maxWidth: '480px', margin: '0 auto', minHeight: '100vh' }}>
      <Header role={permissions.role} onLogout={handleLogout} />

      {/* Navigazione tra Prenota e Agenda (solo per chi può prenotare) */}
      {permissions.canBook && (
        <nav
          style={{
            display: 'flex',
            gap: '8px',
            padding: '12px 16px 0',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('book')}
            style={{
              flex: 1,
              height: '42px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              backgroundColor: activeTab === 'book' ? 'var(--btn-primary-bg)' : 'var(--bg-card)',
              color: activeTab === 'book' ? 'var(--btn-primary-text)' : 'var(--text-primary)',
              fontWeight: '700',
              cursor: 'pointer',
            }}
          >
            Prenota
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('agenda')}
            style={{
              flex: 1,
              height: '42px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              backgroundColor: activeTab === 'agenda' ? 'var(--btn-primary-bg)' : 'var(--bg-card)',
              color: activeTab === 'agenda' ? 'var(--btn-primary-text)' : 'var(--text-primary)',
              fontWeight: '700',
              cursor: 'pointer',
            }}
          >
            Agenda
          </button>
        </nav>
      )}

      {/* Banner reminder all'apertura per il medico */}
      {permissions.role === 'medico' && <DoctorReminders reminders={reminders} />}

      {feedback && (
        <div
          style={{
            margin: '12px 16px 0',
            padding: '10px 12px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            fontSize: '14px',
          }}
        >
          {feedback}
        </div>
      )}

      {activeTab === 'book' && permissions.canBook ? (
        <>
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
        </>
      ) : (
        <AgendaView
          appointments={appointments}
          permissions={permissions}
          onToggleMissing={handleToggleMissing}
          onToggleScheduled={handleToggleScheduled}
          onDelete={handleDelete}
        />
      )}
    </div>
  );
}
