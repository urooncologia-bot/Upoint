import React, { useState, useEffect } from 'react';
import { supabase } from './services/supabaseClient';
import { formatDateISO, formatDateIT } from './engine/scheduling';
import UpointLogo from './components/UpointLogo';
import Login from './components/Login';
import HomeGrid from './components/HomeGrid';
import BookingFlow from './components/BookingFlow';
import ClinicDayView from './components/ClinicDayView';
import AdminPanel from './components/AdminPanel';
import AlertsView from './components/AlertsView';
import DayOverview from './components/DayOverview';
import EfficiencyDashboard from './components/efficiency/EfficiencyDashboard';
import './styles/upoint.css';

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  // Stato Multi-Reparto
  const [allDepartments, setAllDepartments] = useState([]);
  const [accessibleDepartments, setAccessibleDepartments] = useState([]);
  const [activeDepartmentId, setActiveDepartmentId] = useState(null);

  const [clinics, setClinics] = useState([]);
  const [todayCounts, setTodayCounts] = useState({});
  const [unscheduled, setUnscheduled] = useState([]);
  const [myAlerts, setMyAlerts] = useState([]);

  // 'home' | 'today' | 'agenda' | 'queue' | 'alerts' | 'efficiency' | 'admin' | 'profile'
  const [activeTab, setActiveTab] = useState('home');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedClinic, setSelectedClinic] = useState(null);
  const [selectedClinicDate, setSelectedClinicDate] = useState(null);
  const [bookingContext, setBookingContext] = useState(null);

  const [queuePending, setQueuePending] = useState(null);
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
        setActiveDepartmentId(null);
        setAccessibleDepartments([]);
        setDrawerOpen(false);
        setLoadingAuth(false);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') setDrawerOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (profile) {
      const allowedEfficiency = profile.role === 'CEO' || Boolean(profile.can_efficiency);
      if (typeof window !== 'undefined' && window.location.pathname === '/efficientamento') {
        if (allowedEfficiency) {
          setActiveTab('efficiency');
        } else {
          window.history.replaceState({}, '', '/');
          setActiveTab('home');
        }
      }
      loadDepartments(profile);
      loadMyAlerts();
    }
  }, [profile]);

  useEffect(() => {
    if (profile && activeDepartmentId) {
      refreshDepartmentData(activeDepartmentId);
    }
  }, [profile, activeDepartmentId]);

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

  async function loadDepartments(currentProfile = profile) {
    if (!currentProfile) return;

    const [{ data: deptsData }, { data: extraAccess }] = await Promise.all([
      supabase
        .from('departments')
        .select('*')
        .eq('active', true)
        .order('name', { ascending: true }),
      supabase
        .from('profile_departments')
        .select('department_id')
        .eq('profile_id', currentProfile.id),
    ]);

    const allList = deptsData || [];
    setAllDepartments(allList);

    let allowed = [];
    if (currentProfile.role === 'CEO') {
      allowed = allList;
    } else {
      const allowedIds = new Set();
      if (currentProfile.department_id) allowedIds.add(currentProfile.department_id);
      (extraAccess || []).forEach((row) => allowedIds.add(row.department_id));
      allowed = allList.filter((d) => allowedIds.has(d.id));
    }

    setAccessibleDepartments(allowed);

    const stillValid = allowed.some((d) => d.id === activeDepartmentId);
    if (!activeDepartmentId || !stillValid) {
      if (currentProfile.department_id && allowed.some((d) => d.id === currentProfile.department_id)) {
        setActiveDepartmentId(currentProfile.department_id);
      } else if (allowed.length > 0) {
        setActiveDepartmentId(allowed[0].id);
      }
    }
  }

  async function refreshDepartmentData(deptId = activeDepartmentId) {
    if (!deptId) return;

    const { data: sharedRows } = await supabase
      .from('clinic_departments')
      .select('clinic_id')
      .eq('department_id', deptId);

    const sharedIds = (sharedRows || []).map((r) => r.clinic_id);

    let query = supabase
      .from('clinics')
      .select('*, rooms(name, color)')
      .order('grid_position', { ascending: true });

    if (sharedIds.length > 0) {
      query = query.or(`department_id.eq.${deptId},id.in.(${sharedIds.join(',')})`);
    } else {
      query = query.eq('department_id', deptId);
    }

    const { data: clinicsData } = await query;
    const deptClinics = clinicsData || [];
    setClinics(deptClinics);

    const clinicIds = deptClinics.map((c) => c.id);
    await Promise.all([
      loadTodayCounts(clinicIds),
      loadUnscheduled(clinicIds),
    ]);
  }

  async function loadTodayCounts(clinicIds = clinics.map((c) => c.id)) {
    if (!clinicIds || clinicIds.length === 0) {
      setTodayCounts({});
      return;
    }
    const today = formatDateISO(new Date());
    const { data } = await supabase
      .from('appointments')
      .select('clinic_id')
      .eq('appointment_date', today)
      .in('clinic_id', clinicIds);

    const counts = {};
    (data || []).forEach((row) => {
      counts[row.clinic_id] = (counts[row.clinic_id] || 0) + 1;
    });
    setTodayCounts(counts);
  }

  async function loadUnscheduled(clinicIds = clinics.map((c) => c.id)) {
    if (!clinicIds || clinicIds.length === 0) {
      setUnscheduled([]);
      return;
    }
    const { data } = await supabase
      .from('appointments')
      .select('*, clinics(name, color)')
      .eq('scheduled', false)
      .in('clinic_id', clinicIds)
      .order('appointment_date', { ascending: true })
      .order('appointment_time', { ascending: true });
    setUnscheduled(data || []);
  }

  async function loadMyAlerts() {
    if (!profile) return;
    const { data } = await supabase
      .from('alerts')
      .select('*')
      .eq('recipient_id', profile.id)
      .eq('resolved', false)
      .order('created_at', { ascending: false });
    setMyAlerts(data || []);
  }

  async function resolveAlertFromHome(alertId) {
    await supabase.from('alerts').update({ resolved: true }).eq('id', alertId);
    setMyAlerts((prev) => prev.filter((a) => a.id !== alertId));
  }

  async function confirmQueueAction(appt) {
    if (!queuePending) return;

    if (queuePending.action === 'scheduled') {
      await supabase.from('appointments').update({ scheduled: true }).eq('id', appt.id);
      setUnscheduled((prev) => prev.filter((a) => a.id !== appt.id));
    } else if (queuePending.action === 'missing_impegnativa') {
      const nextVal = !appt.missing_impegnativa;
      await supabase
        .from('appointments')
        .update({ missing_impegnativa: nextVal })
        .eq('id', appt.id);

      setUnscheduled((prev) =>
        prev.map((a) => (a.id === appt.id ? { ...a, missing_impegnativa: nextVal } : a))
      );

      if (nextVal && appt.created_by) {
        const clinicName = appt.clinics?.name || 'Prestazione';
        await supabase.from('alerts').insert({
          sender_id: profile.id,
          recipient_id: appt.created_by,
          patient_name: `${appt.patient_last_name} ${appt.patient_first_name}`,
          alert_type: 'Impegnativa mancante',
          message: `Devi fare impegnativa per ${clinicName} per il sig. ${appt.patient_last_name} ${appt.patient_first_name} (visita del ${formatDateIT(appt.appointment_date)})`,
        });
        loadMyAlerts();
      }
    }

    setQueuePending(null);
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
    setDrawerOpen(false);
    setSelectedClinic(null);
    setSelectedClinicDate(null);
    setBookingContext(null);
    setActiveTab('home');
    if (typeof window !== 'undefined' && window.location.pathname === '/efficientamento') {
      window.history.replaceState({}, '', '/');
    }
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

  const isCEO = profile.role === 'CEO';
  const isPrimario = Boolean(profile.can_efficiency);
  const canManageClinics = isCEO || profile.role === 'Medico Master';
  const canAccessEfficiency = isCEO || isPrimario;
  const canSwitchDept = accessibleDepartments.length > 1;
  const activeDept = accessibleDepartments.find((d) => d.id === activeDepartmentId)
    || allDepartments.find((d) => d.id === activeDepartmentId);

  function handleSwitchDepartment(newDeptId) {
    setActiveDepartmentId(newDeptId);
    setSelectedClinic(null);
    setSelectedClinicDate(null);
    setBookingContext(null);
    setQueuePending(null);
  }

  function openTab(tab) {
    if (tab === 'efficiency' && !canAccessEfficiency) return;
    if (tab === 'admin' && !canManageClinics) return;

    setDrawerOpen(false);
    setActiveTab(tab);
    setSelectedClinic(null);
    setSelectedClinicDate(null);
    setBookingContext(null);
    setQueuePending(null);

    if (typeof window !== 'undefined') {
      if (tab === 'efficiency') {
        window.history.replaceState({}, '', '/efficientamento');
      } else if (window.location.pathname === '/efficientamento') {
        window.history.replaceState({}, '', '/');
      }
    }

    if (tab === 'home') {
      refreshDepartmentData();
      loadMyAlerts();
    }
    if (tab === 'queue') {
      loadUnscheduled();
    }
    if (tab === 'alerts') {
      loadMyAlerts();
    }
  }

  function openClinicAtDate(clinic, isoDate = null) {
    setDrawerOpen(false);
    setSelectedClinic(clinic);
    setSelectedClinicDate(isoDate);
  }

  return (
    <div className="up-shell">
      {/* BARRA SUPERIORE CON PULSANTE 3 LINEE GIALLE A SINISTRA */}
      <header className="up-topbar">
        <div className="up-topbar-left">
          <button
            type="button"
            className={`up-hamburger-btn ${drawerOpen ? 'open' : ''}`}
            onClick={() => setDrawerOpen((v) => !v)}
            aria-label="Apri menu di navigazione"
            aria-expanded={drawerOpen}
          >
            <span className="up-hamburger-line" />
            <span className="up-hamburger-line" />
            <span className="up-hamburger-line" />
            {myAlerts.length > 0 && <span className="up-hamburger-dot" />}
          </button>

          <div
            style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }}
            onClick={() => openTab('home')}
          >
            <UpointLogo size="small" />
          </div>

          {canSwitchDept ? (
            <select
              className="up-select"
              style={{ width: 'auto', padding: '5px 10px', fontSize: 12, borderRadius: 999 }}
              value={activeDepartmentId || ''}
              onChange={(e) => handleSwitchDepartment(e.target.value)}
            >
              {accessibleDepartments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          ) : (
            <span className="up-badge-role">{activeDept?.name || profile.role}</span>
          )}
        </div>

        <div className="up-topbar-right">
          <button
            type="button"
            className="up-btn primary"
            style={{ padding: '7px 12px', fontSize: 13 }}
            onClick={() => {
              setDrawerOpen(false);
              setBookingContext({ clinic: null, patient: null });
            }}
          >
            + Prenota
          </button>
          <button
            type="button"
            className={`up-btn ${activeTab === 'agenda' && !selectedClinic && !bookingContext ? 'primary' : 'outline'}`}
            style={{ padding: '7px 11px', fontSize: 13 }}
            onClick={() => openTab('agenda')}
          >
            📅 Agenda
          </button>
        </div>
      </header>

      {/* SFONDO OSCURATO QUANDO LA TENDINA SINISTRA È APERTA */}
      <div
        className={`up-drawer-backdrop ${drawerOpen ? 'open' : ''}`}
        onClick={() => setDrawerOpen(false)}
      />

      {/* MENU A TENDINA LATERALE A SINISTRA */}
      <aside className={`up-left-drawer ${drawerOpen ? 'open' : ''}`} aria-hidden={!drawerOpen}>
        <div className="up-drawer-header">
          <UpointLogo size="small" />
          <button
            type="button"
            className="up-drawer-close"
            onClick={() => setDrawerOpen(false)}
            aria-label="Chiudi menu"
          >
            ✕
          </button>
        </div>

        <div className="up-drawer-userbox">
          <div className="up-drawer-username">{profile.full_name || profile.username}</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            <span className="up-badge-role">{profile.role}</span>
            {isPrimario && !isCEO && (
              <span
                className="up-badge-role"
                style={{
                  background: 'rgba(250, 204, 21, 0.16)',
                  color: '#facc15',
                  borderColor: 'rgba(250, 204, 21, 0.45)',
                }}
              >
                Primario
              </span>
            )}
          </div>

          {canSwitchDept && (
            <label className="up-label" style={{ marginTop: 10 }}>
              Reparto attivo
              <select
                className="up-select"
                style={{ padding: '7px 10px', fontSize: 13 }}
                value={activeDepartmentId || ''}
                onChange={(e) => handleSwitchDepartment(e.target.value)}
              >
                {accessibleDepartments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </label>
          )}
        </div>

        <button
          type="button"
          className="up-btn primary full"
          style={{ marginBottom: 10 }}
          onClick={() => {
            setDrawerOpen(false);
            setBookingContext({ clinic: null, patient: null });
          }}
        >
          + Nuova Prenotazione
        </button>

        <nav className="up-drawer-nav">
          <button
            type="button"
            className={`drawer-item ${activeTab === 'home' && !selectedClinic && !bookingContext ? 'active' : ''}`}
            onClick={() => openTab('home')}
          >
            <span>⊞</span>
            <span>Home Ambulatori</span>
          </button>

          <button
            type="button"
            className={`drawer-item ${activeTab === 'today' ? 'active' : ''}`}
            onClick={() => openTab('today')}
          >
            <span>☀</span>
            <span>Oggi in Reparto</span>
          </button>

          <button
            type="button"
            className={`drawer-item ${activeTab === 'agenda' ? 'active' : ''}`}
            onClick={() => openTab('agenda')}
          >
            <span>📅</span>
            <span>Agenda Completa</span>
          </button>

          <button
            type="button"
            className={`drawer-item ${activeTab === 'queue' ? 'active' : ''}`}
            onClick={() => openTab('queue')}
          >
            <span>✓</span>
            <span>Da Schedulare ({unscheduled.length})</span>
          </button>

          <button
            type="button"
            className={`drawer-item ${activeTab === 'alerts' ? 'active' : ''}`}
            onClick={() => openTab('alerts')}
          >
            <span>!</span>
            <span>
              Segnalazioni{myAlerts.length > 0 ? ` (${myAlerts.length})` : ''}
            </span>
          </button>

          {canAccessEfficiency && (
            <button
              type="button"
              className={`drawer-item ${activeTab === 'efficiency' ? 'active' : ''}`}
              onClick={() => openTab('efficiency')}
            >
              <span>📊</span>
              <span>Efficientamento & Dotazioni</span>
            </button>
          )}

          {canManageClinics && (
            <button
              type="button"
              className={`drawer-item ${activeTab === 'admin' ? 'active' : ''}`}
              onClick={() => openTab('admin')}
            >
              <span>⚙</span>
              <span>Gestione Reparto</span>
            </button>
          )}

          <button
            type="button"
            className={`drawer-item ${activeTab === 'profile' ? 'active' : ''}`}
            onClick={() => openTab('profile')}
          >
            <span>●</span>
            <span>Profilo & Password</span>
          </button>
        </nav>

        <div className="up-drawer-footer">
          <button
            type="button"
            className="up-btn outline full"
            style={{ borderColor: 'rgba(220, 38, 38, 0.45)', color: '#fca5a5' }}
            onClick={handleLogout}
          >
            Esci da Upoint
          </button>
        </div>
      </aside>

      {/* CONTENUTO PRINCIPALE A SCHERMO INTERO */}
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
              refreshDepartmentData();
            }}
          />
        ) : selectedClinic ? (
          <ClinicDayView
            clinic={selectedClinic}
            profile={profile}
            initialDate={selectedClinicDate}
            onBack={() => {
              setSelectedClinic(null);
              setSelectedClinicDate(null);
              refreshDepartmentData();
              loadMyAlerts();
            }}
            onNewBookingInClinic={(c) => setBookingContext({ clinic: c, patient: null })}
            onBookFollowUp={(c, appt) => setBookingContext({ clinic: c, patient: appt })}
            onRefreshCounts={() => {
              refreshDepartmentData();
              loadMyAlerts();
            }}
          />
        ) : activeTab === 'home' ? (
          <div>
            {myAlerts.length > 0 && (
              <div
                className="up-card"
                style={{ borderColor: 'rgba(220, 38, 38, 0.6)', background: 'rgba(220, 38, 38, 0.08)' }}
              >
                <div className="patient-header" style={{ marginBottom: 10 }}>
                  <strong style={{ color: '#fca5a5' }}>
                    ! Hai {myAlerts.length} {myAlerts.length === 1 ? 'segnalazione' : 'segnalazioni'} da gestire
                  </strong>
                </div>
                {myAlerts.map((a) => (
                  <div
                    key={a.id}
                    className="patient-header"
                    style={{
                      padding: '8px 0',
                      borderTop: '1px solid rgba(255,255,255,0.08)',
                      gap: 12,
                    }}
                  >
                    <div style={{ fontSize: 14 }}>
                      <strong>{a.alert_type}:</strong>{' '}
                      {a.message || a.patient_name}
                    </div>
                    <button
                      className="up-btn primary"
                      style={{ padding: '6px 12px', fontSize: 12, whiteSpace: 'nowrap' }}
                      onClick={() => resolveAlertFromHome(a.id)}
                    >
                      ✓ Fatto
                    </button>
                  </div>
                ))}
              </div>
            )}

            <HomeGrid
              clinics={clinics}
              todayCounts={todayCounts}
              isAdmin={canManageClinics}
              onOpenClinic={(c) => openClinicAtDate(c, null)}
              onStartBooking={(c) => setBookingContext({ clinic: c, patient: null })}
              onOpenAdmin={() => openTab('admin')}
            />
          </div>
        ) : activeTab === 'today' ? (
          <DayOverview
            mode="today"
            clinics={clinics}
            onOpenClinicAtDate={openClinicAtDate}
          />
        ) : activeTab === 'agenda' ? (
          <DayOverview
            mode="agenda"
            clinics={clinics}
            onOpenClinicAtDate={openClinicAtDate}
          />
        ) : activeTab === 'queue' ? (
          <div>
            <div className="up-card">
              <h3 style={{ margin: '0 0 4px' }}>Da schedulare ({unscheduled.length})</h3>
              <p className="up-muted">
                Nuovi appuntamenti inseriti dai medici ancora da registrare in {activeDept?.name || 'reparto'}.
              </p>
            </div>

            {unscheduled.length === 0 && (
              <div className="up-card" style={{ textAlign: 'center' }}>
                <p className="up-muted">Tutto schedulato! Nessuna prenotazione in sospeso.</p>
              </div>
            )}

            {unscheduled.map((appt) => {
              const isPendingThis = queuePending?.apptId === appt.id;
              return (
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

                  {!isPendingThis ? (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        className="up-btn primary"
                        style={{ flex: 1, fontSize: 13 }}
                        onClick={() => setQueuePending({ apptId: appt.id, action: 'scheduled' })}
                      >
                        ✓ Segna Schedulato
                      </button>
                      <button
                        className={`up-btn ${appt.missing_impegnativa ? 'danger' : 'outline'}`}
                        style={{ fontSize: 13 }}
                        onClick={() => setQueuePending({ apptId: appt.id, action: 'missing_impegnativa' })}
                      >
                        {appt.missing_impegnativa ? 'Impegnativa mancante' : 'Manca impegnativa'}
                      </button>
                    </div>
                  ) : (
                    <div className="up-alert error" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <span>
                        {queuePending.action === 'scheduled'
                          ? 'Confermi di segnare questo paziente come Schedulato?'
                          : appt.missing_impegnativa
                          ? 'Segnare l’impegnativa come presente?'
                          : `Confermi? Verrà inviato un alert al medico: "Devi fare impegnativa per ${appt.clinics?.name || 'Prestazione'} per il sig. ${appt.patient_last_name} ${appt.patient_first_name}".`}
                      </span>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          className="up-btn primary"
                          style={{ flex: 1, fontSize: 13 }}
                          onClick={() => confirmQueueAction(appt)}
                        >
                          Conferma
                        </button>
                        <button
                          className="up-btn outline"
                          style={{ fontSize: 13 }}
                          onClick={() => setQueuePending(null)}
                        >
                          Annulla
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : activeTab === 'alerts' ? (
          <AlertsView profile={profile} onRefreshCount={loadMyAlerts} />
        ) : activeTab === 'efficiency' && canAccessEfficiency ? (
          <EfficiencyDashboard
            profile={profile}
            departmentId={activeDepartmentId}
            departmentName={activeDept?.name || 'Reparto'}
            clinics={clinics}
            onRefreshClinics={() => refreshDepartmentData()}
          />
        ) : activeTab === 'admin' && canManageClinics ? (
          <AdminPanel
            clinics={clinics}
            profile={profile}
            departments={allDepartments}
            accessibleDepartments={accessibleDepartments}
            activeDepartmentId={activeDepartmentId}
            onSelectDepartment={handleSwitchDepartment}
            onRefreshDepartments={() => loadDepartments(profile)}
            onRefreshClinics={() => refreshDepartmentData()}
          />
        ) : (
          <div className="up-card">
            <h3 style={{ marginTop: 0 }}>Il tuo Profilo</h3>
            <p className="up-muted" style={{ marginBottom: 4 }}>
              <strong>Nome:</strong> {profile.full_name}
            </p>
            <p className="up-muted" style={{ marginBottom: 4 }}>
              <strong>Reparto attivo:</strong> {activeDept?.name || 'Non assegnato'}
            </p>
            <p className="up-muted" style={{ marginBottom: 4 }}>
              <strong>Ruolo:</strong> {profile.role} {isPrimario && !isCEO ? '• Flag Primario attivo' : ''}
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
    </div>
  );
}
