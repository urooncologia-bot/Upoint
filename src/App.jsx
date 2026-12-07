import React, { useState, useEffect } from 'react';
import { supabase } from './services/supabaseClient';
import { formatDateISO, formatDateIT } from './engine/scheduling';
import UpointLogo from './components/UpointLogo';
import Login from './components/Login';
import HomeGrid from './components/HomeGrid';
import BookingFlow from './components/BookingFlow';
import ClinicDayView from './components/ClinicDayView';
import AdminPanel from './components/AdminPanel';
import './styles/upoint.css';

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  const [clinics, setClinics] = useState([]);
  const [todayCounts, setTodayCounts] = useState({});
  const [unscheduled, setUnscheduled] = useState([]);

  const [activeTab, setActiveTab] = useState('home');
  const [selectedClinic, setSelectedClinic] = useState(null);
  const [bookingContext, setBookingContext] = useState(null);

  const [newPassword, setNewPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) loadProfile(data.session.user.id);
      else setLoadingAuth(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      if (newSession) loadProfile(newSession.user.id);
      else {
        setProfile(null);
        setLoadingAuth(false);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (profile) {
      loadClinics();
      loadTodayCounts();
      loadUnscheduled();
    }
  }, [profile]);

  async function loadProfile(userId) {
    setLoadingAuth(true);
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    setProfile(data || null);
    setLoadingAuth(false);
  }

  async function loadClinics() {
    const { data } = await supabase
      .from('clinics')
      .select('*')
      .order('grid_position', { ascending: true });
    setClinics(data || []);
  }

  async function loadTodayCounts() {
    const today = formatDateISO(new Date());
    const { data } = await supabase
      .from('appointments')
      .select('clinic_id')
      .eq('appointment_date', today);

    const counts = {};
    (data || []).forEach((row) => {
      counts[row.clinic_id] = (counts[row.clinic_id] || 0) + 1;
    });
    setTodayCounts(counts);
  }

  async function loadUnscheduled() {
    const { data } = await supabase
      .from('appointments')
      .select('*, clinics(name, color)')
      .eq('scheduled', false)
      .order('appointment_date', { ascending: true })
      .order('appointment_time', { ascending: true });
    setUnscheduled(data || []);
  }

  async function markScheduled(apptId) {
    await supabase.from('appointments').update({ scheduled: true }).eq('id', apptId);
    setUnscheduled((prev) => prev.filter((a) => a.id !== apptId));
  }

  async function toggleMissingImpegnativa(appt) {
    const nextVal = !appt.missing_impegnativa;
    await supabase
      .from('appointments')
      .update({ missing_impegnativa: nextVal })
      .eq('id', appt.id);
    setUnscheduled((prev) =>
      prev.map((a) => (a.id === appt.id ? { ...a, missing_impegnativa: nextVal } : a))
    );
  }

  async function handlePasswordChange(e) {
    e.preventDefault();
    setPwdMsg('');
    if (newPassword.length < 6) {
      setPwdMsg('La password deve avere almeno 6 caratteri.');
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      setPwdMsg('Errore durante il cambio password.');
    } else {
      setPwdMsg('Password aggiornata con successo.');
      setNewPassword('');
    }
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    setSelectedClinic(null);
    setBookingContext(null);
    setActiveTab('home');
  }

  if (loadingAuth) {
    return (
      <div className="login-page">
        <UpointLogo size="large" />
      </div>
    );
  }

  if (!session || !profile) {
    return <Login />;
  }

  const isAdmin = profile.role === 'CEO' || profile.role === 'Medico Master';

  function openTab(tab) {
    setActiveTab(tab);
    setSelectedClinic(null);
    setBookingContext(null);
    if (tab === 'home') {
      loadClinics();
      loadTodayCounts();
    }
    if (tab === 'queue') {
      loadUnscheduled();
    }
  }

  return (
    <div className="up-shell">
      {/* BARRA IN ALTO (visibile solo su smartphone) */}
      <header className="up-topbar">
        <div className="up-topbar-title">
          <UpointLogo size="small" />
          <span className="up-badge-role">{profile.role}</span>
        </div>
        <button
          className="up-btn outline"
          style={{ padding: '6px 12px', fontSize: 13 }}
          onClick={handleLogout}
        >
          Esci
        </button>
      </header>

      {/* CONTENUTO PRINCIPALE */}
      <main className="up-main">
        {bookingContext ? (
          <BookingFlow
            clinics={clinics}
            profile={profile}
            initialClinic={bookingContext.clinic}
            initialPatient={bookingContext.patient}
            onCancel={() => setBookingContext(null)}
            onDone={() => {
              setBookingContext(null);
              loadTodayCounts();
              loadUnscheduled();
            }}
          />
        ) : selectedClinic ? (
          <ClinicDayView
            clinic={selectedClinic}
            onBack={() => {
              setSelectedClinic(null);
              loadTodayCounts();
            }}
            onNewBookingInClinic={(c) => setBookingContext({ clinic: c, patient: null })}
            onBookFollowUp={(c, appt) => setBookingContext({ clinic: c, patient: appt })}
            onRefreshCounts={() => {
              loadTodayCounts();
              loadUnscheduled();
            }}
          />
        ) : activeTab === 'home' ? (
          <HomeGrid
            clinics={clinics}
            todayCounts={todayCounts}
            isAdmin={isAdmin}
            onOpenClinic={(c) => setSelectedClinic(c)}
            onStartBooking={(c) => setBookingContext({ clinic: c, patient: null })}
            onOpenAdmin={() => openTab('admin')}
          />
        ) : activeTab === 'queue' ? (
          <div>
            <div className="up-card">
              <h3 style={{ margin: '0 0 4px' }}>Da schedulare ({unscheduled.length})</h3>
              <p className="up-muted">
                Nuovi appuntamenti inseriti dai medici ancora da registrare.
              </p>
            </div>

            {unscheduled.length === 0 && (
              <div className="up-card" style={{ textAlign: 'center' }}>
                <p className="up-muted">Tutto schedulato! Nessuna prenotazione in sospeso.</p>
              </div>
            )}

            {unscheduled.map((appt) => (
              <div key={appt.id} className="patient-row">
                <div className="patient-header">
                  <div>
                    <strong>
                      {appt.patient_last_name} {appt.patient_first_name}
                    </strong>
                    <div className="up-muted" style={{ fontSize: 13 }}>
                      {appt.clinics?.name} • {formatDateIT(appt.appointment_date)} ore{' '}
                      {appt.appointment_time.slice(0, 5)}
                    </div>
                  </div>
                  <div className="patient-tags">
                    {appt.is_extra_slot && <span className="tag extra">EXTRA</span>}
                    {appt.missing_impegnativa && <span className="tag warn">No impegnativa</span>}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="up-btn primary"
                    style={{ flex: 1, fontSize: 13 }}
                    onClick={() => markScheduled(appt.id)}
                  >
                    ✓ Segna Schedulato
                  </button>
                  <button
                    className={`up-btn ${appt.missing_impegnativa ? 'danger' : 'outline'}`}
                    style={{ fontSize: 13 }}
                    onClick={() => toggleMissingImpegnativa(appt)}
                  >
                    {appt.missing_impegnativa ? 'Impegnativa mancante' : 'Segnala impegnativa'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : activeTab === 'admin' && isAdmin ? (
          <AdminPanel
            clinics={clinics}
            profile={profile}
            onRefreshClinics={loadClinics}
          />
        ) : (
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>Il tuo Profilo</h3>
            <p className="up-muted" style={{ marginBottom: 4 }}>
              <strong>Nome:</strong> {profile.full_name}
            </p>
            <p className="up-muted" style={{ marginBottom: 4 }}>
              <strong>Username:</strong> {profile.username}
            </p>
            <p className="up-muted" style={{ marginBottom: 18 }}>
              <strong>Email:</strong> {profile.email}
            </p>

            <form onSubmit={handlePasswordChange} className="up-form" style={{ marginBottom: 18 }}>
              <label className="up-label">
                Cambia password
                <input
                  type="password"
                  className="up-input"
                  placeholder="Nuova password (min. 6 caratteri)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </label>
              {pwdMsg && <div className="up-alert success">{pwdMsg}</div>}
              <button type="submit" className="up-btn outline full">
                Aggiorna Password
              </button>
            </form>

            <button className="up-btn danger full" onClick={handleLogout}>
              Esci da Upoint
            </button>
          </div>
        )}
      </main>

      {/* NAVIGAZIONE: barra in basso su smartphone, sidebar a sinistra su PC */}
      <nav className="up-bottom-nav">
        <div className="desktop-only sidebar-brand">
          <UpointLogo size="small" />
          <div>
            <span className="up-badge-role">{profile.role}</span>
          </div>
          <span className="sidebar-user">{profile.full_name || profile.username}</span>
        </div>

        <button
          className="desktop-only up-btn danger full"
          style={{ marginBottom: 10 }}
          onClick={() => setBookingContext({ clinic: null, patient: null })}
        >
          + Nuova Prenotazione
        </button>

        <button
          className={`nav-item ${activeTab === 'home' && !selectedClinic && !bookingContext ? 'active' : ''}`}
          onClick={() => openTab('home')}
        >
          <span>⊞</span>
          <span>Home</span>
        </button>

        <button
          className={`nav-item ${activeTab === 'queue' ? 'active' : ''}`}
          onClick={() => openTab('queue')}
        >
          <span>✓</span>
          <span>Da schedulare ({unscheduled.length})</span>
        </button>

        {isAdmin && (
          <button
            className={`nav-item ${activeTab === 'admin' ? 'active' : ''}`}
            onClick={() => openTab('admin')}
          >
            <span>⚙</span>
            <span>Gestione</span>
          </button>
        )}

        <button
          className={`nav-item ${activeTab === 'profile' ? 'active' : ''}`}
          onClick={() => openTab('profile')}
        >
          <span>●</span>
          <span>Profilo</span>
        </button>

        <button
          className="desktop-only up-btn outline full"
          style={{ marginTop: 'auto', borderColor: 'rgba(220, 38, 38, 0.45)', color: '#fca5a5' }}
          onClick={handleLogout}
        >
          Esci da Upoint
        </button>
      </nav>
    </div>
  );
}
