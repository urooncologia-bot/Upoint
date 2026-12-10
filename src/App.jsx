import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from './services/supabaseClient';
import { formatDateISO, formatDateIT } from './engine/scheduling';
import { installGlobalButtonFeedback, triggerHapticTap } from './engine/tactileFeedback';
import UpointLogo from './components/UpointLogo';
import Login from './components/Login';
import HomeGrid from './components/HomeGrid';
import BookingFlow from './components/BookingFlow';
import RoomDayView from './components/RoomDayView';
import ReceptionView from './components/ReceptionView';
import WaitingRoomDisplay from './components/WaitingRoomDisplay';
import AdminPanel from './components/AdminPanel';
import AlertsView from './components/AlertsView';
import DayOverview from './components/DayOverview';
import AgendaCsvImport from './components/AgendaCsvImport';
import PatientSearchModal from './components/PatientSearchModal';
import EfficiencyDashboard from './components/efficiency/EfficiencyDashboard';
import './styles/upoint.css';

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  // Flusso dedicato al ritorno dal link email "Password dimenticata"
  const [isRecoveryMode, setIsRecoveryMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    const hash = window.location.hash || '';
    const search = window.location.search || '';
    return hash.includes('type=recovery') || search.includes('type=recovery');
  });
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [recoveryConfirm, setRecoveryConfirm] = useState('');
  const [recoveryMsg, setRecoveryMsg] = useState('');
  const [recoveryError, setRecoveryError] = useState('');
  const [savingRecovery, setSavingRecovery] = useState(false);

  // Stato Multi-Reparto
  const [allDepartments, setAllDepartments] = useState([]);
  const [accessibleDepartments, setAccessibleDepartments] = useState([]);
  const [activeDepartmentId, setActiveDepartmentId] = useState(null);

  const [clinics, setClinics] = useState([]);
  const [todayAppointments, setTodayAppointments] = useState([]);
  const [unscheduled, setUnscheduled] = useState([]);
  const [myAlerts, setMyAlerts] = useState([]);
  const [supervisionAlertsCount, setSupervisionAlertsCount] = useState(0);

  // 'home' | 'agenda' | 'import_csv' | 'reception' | 'display' | 'queue' | 'alerts' | 'efficiency' | 'admin' | 'profile'
  const [activeTab, setActiveTab] = useState('home');
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [selectedRoomDate, setSelectedRoomDate] = useState(null);
  const [bookingContext, setBookingContext] = useState(null);
  const [showPatientSearch, setShowPatientSearch] = useState(false);

  // Toggle riservato al CEO per attivare/nascondere la spunta CUP ✓ nella plancia
  const [ceoShowCupBadge, setCeoShowCupBadge] = useState(false);
  const [uPressed, setUPressed] = useState(false);

  const [notifPermission, setNotifPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [notifMsg, setNotifMsg] = useState('');

  const [queuePending, setQueuePending] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [pwdMsg, setPwdMsg] = useState('');

  useEffect(() => {
    return installGlobalButtonFeedback();
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) loadProfile(data.session.user.id);
      else setLoadingAuth(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
        setRecoveryPassword('');
        setRecoveryConfirm('');
        setRecoveryMsg('');
        setRecoveryError('');
      }
      setSession(newSession);
      if (newSession) loadProfile(newSession.user.id);
      else {
        setProfile(null);
        setActiveDepartmentId(null);
        setAccessibleDepartments([]);
        setLoadingAuth(false);
      }
    });

    return () => listener.subscription.unsubscribe();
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

  // Aggiornamento in tempo reale dello stato pazienti della giornata (lampeggio Stanze)
  useEffect(() => {
    if (!profile || !activeDepartmentId) return;

    const channel = supabase
      .channel('home-rooms-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'appointments' },
        () => {
          loadTodayAppointments();
          loadUnscheduled();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile, activeDepartmentId, clinics.length]);

  // Ascolto in tempo reale delle segnalazioni personali + notifica sul dispositivo
  useEffect(() => {
    if (!profile) return;

    const alertChannel = supabase
      .channel(`alerts-live-${profile.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'alerts',
          filter: `recipient_id=eq.${profile.id}`,
        },
        (payload) => {
          loadMyAlerts();
          const newAlert = payload.new;
          triggerDeviceAlertNotification(
            newAlert?.alert_type || 'Segnalazione Upoint',
            newAlert?.message || 'Hai ricevuto una nuova segnalazione.'
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(alertChannel);
    };
  }, [profile]);

  async function triggerDeviceAlertNotification(title, body) {
    triggerHapticTap(30);
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification(`Upoint — ${title}`, {
          body,
          icon: '/icon.svg',
          badge: '/icon.svg',
          vibrate: [180, 80, 180],
        });
        return;
      }
    } catch {
      // Fallback su Notification standard
    }

    try {
      new Notification(`Upoint — ${title}`, { body, icon: '/icon.svg' });
    } catch {
      // Ignora se bloccato
    }
  }

  async function handleEnableDeviceNotifications() {
    setNotifMsg('');
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifMsg(
        'Su iPhone/iPad devi prima aggiungere Upoint alla schermata Home da Safari e aprirla dalla sua icona.'
      );
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      setNotifPermission(permission);
      if (permission === 'granted') {
        setNotifMsg('Notifiche attivate su questo dispositivo!');
        await triggerDeviceAlertNotification(
          'Notifiche attive',
          'Riceverai qui gli avvisi di impegnative mancanti e segnalazioni.'
        );
      } else {
        setNotifMsg(
          'Permesso notifiche non concesso. Puoi abilitarlo dalle Impostazioni del telefono > Upoint.'
        );
      }
    } catch {
      setNotifMsg('Impossibile attivare le notifiche su questo browser.');
    }
  }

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
    if (currentProfile.role === 'CEO' || currentProfile.role === 'Admin') {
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
      if (
        currentProfile.department_id &&
        allowed.some((d) => d.id === currentProfile.department_id)
      ) {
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
      .select('*, rooms(id, name, color)')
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
      loadTodayAppointments(clinicIds),
      loadUnscheduled(clinicIds),
    ]);
  }

  async function loadTodayAppointments(clinicIds = clinics.map((c) => c.id)) {
    if (!clinicIds || clinicIds.length === 0) {
      setTodayAppointments([]);
      return;
    }
    const today = formatDateISO(new Date());
    const { data } = await supabase
      .from('appointments')
      .select('id, clinic_id, visit_status, arrival_number')
      .eq('appointment_date', today)
      .in('clinic_id', clinicIds);

    setTodayAppointments(data || []);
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
    const isCEOUser = profile.role === 'CEO' || profile.role === 'Admin';
    const isPrimarioUser = Boolean(profile.can_efficiency) && !isCEOUser;

    const { data: mine } = await supabase
      .from('alerts')
      .select('*')
      .eq('recipient_id', profile.id)
      .eq('resolved', false)
      .order('created_at', { ascending: false });

    setMyAlerts(mine || []);

    if (isCEOUser || isPrimarioUser) {
      const { data: others } = await supabase
        .from('alerts')
        .select('id')
        .neq('recipient_id', profile.id)
        .eq('resolved', false);
      setSupervisionAlertsCount((others || []).length);
    } else {
      setSupervisionAlertsCount(0);
    }
  }

  // Costruisce le Stanze raggruppando le prestazioni attive per room_id
  const rooms = useMemo(() => {
    const activeClinics = clinics
      .filter((c) => c.active)
      .sort((a, b) => (a.grid_position || 999) - (b.grid_position || 999));

    const map = new Map();

    activeClinics.forEach((clinic) => {
      const rId = clinic.room_id || 'unassigned';
      if (!map.has(rId)) {
        map.set(rId, {
          id: rId,
          name: clinic.rooms?.name || 'Senza stanza assegnata',
          color: clinic.rooms?.color || clinic.color || '#facc15',
          clinics: [],
          clinicIds: [],
          minPosition: clinic.grid_position || 999,
          todayCount: 0,
          arrivedCount: 0,
        });
      }
      const entry = map.get(rId);
      entry.clinics.push(clinic);
      entry.clinicIds.push(clinic.id);
      if ((clinic.grid_position || 999) < entry.minPosition) {
        entry.minPosition = clinic.grid_position || 999;
      }
    });

    const list = Array.from(map.values()).sort((a, b) => a.minPosition - b.minPosition);

    list.forEach((room) => {
      const roomAppts = todayAppointments.filter((a) => room.clinicIds.includes(a.clinic_id));
      room.todayCount = roomAppts.length;
      room.arrivedCount = roomAppts.filter((a) => a.visit_status === 'arrived').length;
    });

    return list;
  }, [clinics, todayAppointments]);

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
        const patientFullName = `${appt.patient_last_name} ${appt.patient_first_name}`;
        const alertMsg = `Devi fare impegnativa per ${clinicName} per il sig. ${patientFullName} (visita del ${formatDateIT(appt.appointment_date)})`;

        await supabase.from('alerts').insert({
          sender_id: profile.id,
          recipient_id: appt.created_by,
          patient_name: patientFullName,
          alert_type: 'Impegnativa mancante',
          message: alertMsg,
        });

        supabase.functions
          .invoke('send-alert-email', {
            body: {
              recipient_id: appt.created_by,
              patient_name: patientFullName,
              alert_type: 'Impegnativa mancante',
              message: alertMsg,
            },
          })
          .catch(() => {});

        loadMyAlerts();
      }
    }

    setQueuePending(null);
  }

  async function handleCompletePasswordRecovery(e) {
    e.preventDefault();
    setRecoveryError('');
    setRecoveryMsg('');

    if (recoveryPassword.length < 6) {
      setRecoveryError('La nuova password deve avere almeno 6 caratteri.');
      return;
    }
    if (recoveryPassword !== recoveryConfirm) {
      setRecoveryError('Le due password non coincidono.');
      return;
    }

    setSavingRecovery(true);
    const { error } = await supabase.auth.updateUser({ password: recoveryPassword });
    setSavingRecovery(false);

    if (error) {
      setRecoveryError(error.message || 'Errore durante l’aggiornamento della password.');
      return;
    }

    setRecoveryMsg('Password aggiornata con successo! Accesso in corso...');
    if (typeof window !== 'undefined' && window.location.hash) {
      window.history.replaceState({}, '', window.location.pathname || '/');
    }
    setTimeout(() => {
      setIsRecoveryMode(false);
      setRecoveryPassword('');
      setRecoveryConfirm('');
      setRecoveryMsg('');
      setActiveTab('home');
    }, 900);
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
    setIsRecoveryMode(false);
    setSelectedRoom(null);
    setSelectedRoomDate(null);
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

  // SCHERMATA DEDICATA AL RIPRISTINO PASSWORD DOPO CLIC SUL LINK EMAIL
  if (isRecoveryMode) {
    return (
      <div className="login-page">
        <div className="up-card" style={{ width: '100%', maxWidth: 400, padding: 24 }}>
          <div style={{ textAlign: 'center', marginBottom: 16 }}>
            <UpointLogo size="large" />
            <h3 style={{ margin: '12px 0 4px' }}>Imposta nuova password</h3>
            <p className="up-muted" style={{ fontSize: 13 }}>
              Ciao <strong>{profile.full_name}</strong>, inserisci la nuova password per il tuo
              account Upoint.
            </p>
          </div>

          <form onSubmit={handleCompletePasswordRecovery} className="up-form">
            <label className="up-label">
              Nuova password (min. 6 caratteri)
              <input
                type="password"
                className="up-input"
                placeholder="Digita la nuova password"
                value={recoveryPassword}
                onChange={(e) => setRecoveryPassword(e.target.value)}
                autoFocus
                required
              />
            </label>

            <label className="up-label">
              Conferma nuova password
              <input
                type="password"
                className="up-input"
                placeholder="Ripeti la nuova password"
                value={recoveryConfirm}
                onChange={(e) => setRecoveryConfirm(e.target.value)}
                required
              />
            </label>

            {recoveryError && <div className="up-alert error">{recoveryError}</div>}
            {recoveryMsg && <div className="up-alert success">{recoveryMsg}</div>}

            <button
              type="submit"
              className="up-btn gold full"
              disabled={savingRecovery}
              style={{ marginTop: 4 }}
            >
              {savingRecovery ? 'Salvataggio...' : 'Salva nuova password'}
            </button>

            <button
              type="button"
              className="up-link-btn"
              style={{ alignSelf: 'center', marginTop: 6 }}
              onClick={() => {
                if (typeof window !== 'undefined' && window.location.hash) {
                  window.history.replaceState({}, '', window.location.pathname || '/');
                }
                setIsRecoveryMode(false);
              }}
            >
              Salta e vai alle Stanze
            </button>
          </form>
        </div>
      </div>
    );
  }

  const isCEO = profile.role === 'CEO' || profile.role === 'Admin';
  const isPrimario = Boolean(profile.can_efficiency);
  const isNurseMaster = profile.role === 'Infermiere Master';
  const isCoordinator =
    Boolean(profile.is_coordinator) &&
    ['Infermiere', 'Infermiere Master'].includes(profile.role);
  const isDoctorRole = ['CEO', 'Admin', 'Medico Master', 'Medico'].includes(profile.role);

  // Importazione CSV abilitata per Admin/CEO, Medico Master e Infermiere Master
  const canImportCsv = ['CEO', 'Admin', 'Medico Master', 'Infermiere Master'].includes(profile.role);

  const canManageClinics =
    isCEO ||
    isPrimario ||
    profile.role === 'Medico Master' ||
    isNurseMaster ||
    isCoordinator;
  const canAccessEfficiency = isCEO || isPrimario;
  const canSeeCupBadge = isNurseMaster || (isCEO && ceoShowCupBadge);
  const canSeeReception = isNurseMaster || isCEO;
  const canSwitchDept = accessibleDepartments.length > 1;

  const activeDept =
    accessibleDepartments.find((d) => d.id === activeDepartmentId) ||
    allDepartments.find((d) => d.id === activeDepartmentId);

  const isAwayFromHome =
    activeTab !== 'home' || Boolean(selectedRoom) || Boolean(bookingContext);

  function triggerTactileHome() {
    setUPressed(true);
    triggerHapticTap(16);
    setTimeout(() => setUPressed(false), 160);
    openTab('home');
  }

  function handleSwitchDepartment(newDeptId) {
    setActiveDepartmentId(newDeptId);
    setSelectedRoom(null);
    setSelectedRoomDate(null);
    setBookingContext(null);
    setQueuePending(null);
  }

  function openTab(tab) {
    if (tab === 'efficiency' && !canAccessEfficiency) return;
    if (tab === 'admin' && !canManageClinics) return;
    if (tab === 'import_csv' && !canImportCsv) return;
    if (tab === 'reception' && !canSeeReception) return;
    if (tab === 'display' && !isCEO) return;

    setActiveTab(tab);
    setSelectedRoom(null);
    setSelectedRoomDate(null);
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
    const rId = clinic.room_id || 'unassigned';
    const targetRoom = rooms.find((r) => r.id === rId) || {
      id: rId,
      name: clinic.rooms?.name || clinic.name,
      color: clinic.rooms?.color || clinic.color || '#2563eb',
      clinics: [clinic],
      clinicIds: [clinic.id],
    };
    setSelectedRoom(targetRoom);
    setSelectedRoomDate(isoDate);
  }

  const waitingInSalaCount = todayAppointments.filter(
    (a) => a.visit_status === 'arrived'
  ).length;

  const isAgendaActive = activeTab === 'agenda' && !selectedRoom && !bookingContext;
  const isCsvActive = activeTab === 'import_csv' && !selectedRoom && !bookingContext;

  return (
    <div className="up-shell">
      {showPatientSearch && (
        <PatientSearchModal
          clinics={clinics}
          onClose={() => setShowPatientSearch(false)}
          onOpenClinicAtDate={openClinicAtDate}
          onBookFollowUp={(appt) =>
            setBookingContext({ clinic: null, patient: appt, isWalkIn: false })
          }
          onDataChanged={() => refreshDepartmentData()}
        />
      )}

      {/* PLANCIA SUPERIORE UNICA (ZERO BARRA LATERALE) */}
      <header className="up-topbar">
        {/* SINISTRA: Tasto tattile U + point + Reparto */}
        <div className="up-topbar-left">
          <div className="up-home-brand-wrap">
            <button
              type="button"
              className={`up-tactile-u-btn ${isAwayFromHome ? 'is-away' : ''} ${
                uPressed ? 'is-pressed' : ''
              }`}
              onClick={triggerTactileHome}
              title="Torna alle Stanze"
              aria-label="Torna alle Stanze"
            >
              <span className="up-tactile-u-glyph">U</span>
            </button>
            <button
              type="button"
              className="up-brand-point-btn"
              onClick={triggerTactileHome}
              title="Torna alle Stanze"
            >
              point
            </button>
          </div>

          {canSwitchDept ? (
            <select
              className="up-select up-dept-select-compact"
              style={{ width: 'auto', padding: '5px 10px', fontSize: 12, borderRadius: 999 }}
              value={activeDepartmentId || ''}
              onChange={(e) => handleSwitchDepartment(e.target.value)}
            >
              {accessibleDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="up-badge-role">{activeDept?.name || profile.role}</span>
          )}
        </div>

        {/* CENTRO: Spie vive di stato (✓ CUP, ! Segnalazioni, Accettazione) */}
        <div className="up-topbar-center">
          {/* Spunta ✓: visibile solo a Infermiere Master (o CEO se attivata) */}
          {canSeeCupBadge && (
            <button
              type="button"
              className={`up-status-pill ${
                unscheduled.length > 0 ? 'cup-pending' : 'cup-clear'
              }`}
              onClick={() => openTab('queue')}
              title={
                unscheduled.length > 0
                  ? `${unscheduled.length} pazienti da schedulare al CUP`
                  : 'Tutti i pazienti sono schedulati'
              }
            >
              <span>✓</span>
              {unscheduled.length > 0 && <span>{unscheduled.length}</span>}
            </button>
          )}

          {/* Punto esclamativo !: rosso per il Medico solo se ha segnalazioni personali */}
          {isDoctorRole && myAlerts.length > 0 && (
            <button
              type="button"
              className="up-status-pill alert-red"
              onClick={() => openTab('alerts')}
              title={`Hai ${myAlerts.length} segnalazioni personali`}
            >
              <span>!</span>
              <span>{myAlerts.length}</span>
            </button>
          )}

          {/* Supervisione segnalazioni discreta per Primario/CEO quando non ne hanno di personali */}
          {(isCEO || isPrimario) && myAlerts.length === 0 && supervisionAlertsCount > 0 && (
            <button
              type="button"
              className="up-status-pill alert-supervision"
              onClick={() => openTab('alerts')}
              title="Supervisione segnalazioni medici"
            >
              <span>!</span>
            </button>
          )}

          {/* Accettazione alfabetica: icona dedicata per Infermiere Master e CEO */}
          {canSeeReception && (
            <button
              type="button"
              className={`up-status-pill reception-btn ${
                activeTab === 'reception' && !selectedRoom && !bookingContext ? 'active' : ''
              }`}
              onClick={() => openTab('reception')}
              title="Accettazione pazienti in ordine alfabetico"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <polyline points="16 11 18 13 22 9" />
              </svg>
              <span className="desktop-tablet-only" style={{ fontSize: 12 }}>
                Accettazione
              </span>
              {waitingInSalaCount > 0 && <span>({waitingInSalaCount})</span>}
            </button>
          )}
        </div>

        {/* DESTRA: Cerca Paziente, + Prenota, Agenda, Importa CSV, Icone Tablet/PC e Profilo */}
        <div className="up-topbar-right">
          <button
            type="button"
            className="up-icon-btn"
            onClick={() => setShowPatientSearch(true)}
            title="Cerca Paziente (visite passate e future)"
            aria-label="Cerca Paziente"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </button>

          <button
            type="button"
            className="up-btn primary"
            style={{ padding: '7px 11px', fontSize: 13 }}
            onClick={() =>
              setBookingContext({ clinic: null, patient: null, isWalkIn: false })
            }
          >
            + Prenota
          </button>

          <button
            type="button"
            className="up-btn"
            style={{
              padding: '7px 12px',
              fontSize: 13,
              fontWeight: 700,
              backgroundColor: isAgendaActive ? '#fde047' : '#facc15',
              color: '#09090b',
              border: isAgendaActive ? '2px solid #ffffff' : '1px solid #eab308',
              boxShadow: isAgendaActive
                ? '0 0 0 2px rgba(250, 204, 21, 0.45)'
                : '0 2px 6px rgba(250, 204, 21, 0.25)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
            onClick={() => openTab('agenda')}
            title="Agenda Completa"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#09090b"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <span>Agenda</span>
          </button>

          {/* Importa CSV da vecchio gestionale — Visibile su tutti gli schermi per Utenti Master */}
          {canImportCsv && (
            <button
              type="button"
              className={`up-btn ${isCsvActive ? 'gold' : 'outline'}`}
              style={{
                padding: '7px 11px',
                fontSize: 13,
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                borderColor: isCsvActive ? '#facc15' : 'rgba(250, 204, 21, 0.5)',
                color: isCsvActive ? '#09090b' : '#fde047',
              }}
              onClick={() => openTab('import_csv')}
              title="Importa Agenda da CSV"
              aria-label="Importa Agenda CSV"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              <span>Importa CSV</span>
            </button>
          )}

          {/* Efficientamento (Grafico con freccia in alto) — SOLO Tablet e PC */}
          {canAccessEfficiency && (
            <button
              type="button"
              className={`up-icon-btn desktop-tablet-only ${
                activeTab === 'efficiency' && !selectedRoom && !bookingContext ? 'active' : ''
              }`}
              onClick={() => openTab('efficiency')}
              title="Efficientamento & Dotazioni"
              aria-label="Efficientamento"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="20" x2="18" y2="10" />
                <line x1="12" y1="20" x2="12" y2="4" />
                <line x1="6" y1="20" x2="6" y2="14" />
                <polyline points="3 9 9 4 14 7 21 2" />
                <polyline points="17 2 21 2 21 6" />
              </svg>
            </button>
          )}

          {/* Gestione Reparto (Chiave inglese e cacciavite) — SOLO Tablet e PC */}
          {canManageClinics && (
            <button
              type="button"
              className={`up-icon-btn desktop-tablet-only ${
                activeTab === 'admin' && !selectedRoom && !bookingContext ? 'active' : ''
              }`}
              onClick={() => openTab('admin')}
              title="Gestione Reparto & Personale"
              aria-label="Gestione Reparto"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
              </svg>
            </button>
          )}

          {/* Schermo Sala d'Attesa (Monitor) — SOLO CEO */}
          {isCEO && (
            <button
              type="button"
              className={`up-icon-btn desktop-tablet-only ${
                activeTab === 'display' && !selectedRoom && !bookingContext ? 'active' : ''
              }`}
              onClick={() => openTab('display')}
              title="Display Sala d'Attesa (Solo CEO)"
              aria-label="Display Sala d'Attesa"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                <line x1="8" y1="21" x2="16" y2="21" />
                <line x1="12" y1="17" x2="12" y2="21" />
              </svg>
            </button>
          )}

          {/* Profilo (Omino) — Visibile su tutti i dispositivi */}
          <button
            type="button"
            className={`up-icon-btn ${
              activeTab === 'profile' && !selectedRoom && !bookingContext ? 'active' : ''
            }`}
            onClick={() => openTab('profile')}
            title="Il tuo Profilo"
            aria-label="Profilo"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </button>
        </div>
      </header>

      {/* CONTENUTO PRINCIPALE */}
      <main className="up-main">
        {isAwayFromHome && (
          <div className="up-back-strip" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="up-back-rooms-btn"
              onClick={() => openTab('home')}
            >
              ← Stanze
            </button>

            {isAgendaActive && canImportCsv && (
              <button
                type="button"
                className="up-btn outline"
                style={{
                  padding: '6px 12px',
                  fontSize: 13,
                  borderColor: 'rgba(250, 204, 21, 0.55)',
                  color: '#fde047',
                }}
                onClick={() => openTab('import_csv')}
              >
                📥 Importa Agenda da CSV
              </button>
            )}
          </div>
        )}

        {bookingContext ? (
          <BookingFlow
            clinics={clinics}
            profile={profile}
            initialClinic={bookingContext.clinic}
            initialPatient={bookingContext.patient}
            isWalkIn={Boolean(bookingContext.isWalkIn)}
            onCancel={() => setBookingContext(null)}
            onDone={() => {
              setBookingContext(null);
              refreshDepartmentData();
            }}
          />
        ) : selectedRoom ? (
          <RoomDayView
            room={selectedRoom}
            profile={profile}
            initialDate={selectedRoomDate}
            onBookFollowUp={(appt) =>
              setBookingContext({ clinic: null, patient: appt, isWalkIn: false })
            }
            onOpenWalkIn={(rm) =>
              setBookingContext({
                clinic: rm.clinics?.[0] || null,
                patient: null,
                isWalkIn: true,
              })
            }
            onRefreshData={() => {
              refreshDepartmentData();
              loadMyAlerts();
            }}
          />
        ) : activeTab === 'home' ? (
          <HomeGrid
            rooms={rooms}
            isAdmin={canManageClinics}
            onOpenRoom={(rm) => {
              setSelectedRoom(rm);
              setSelectedRoomDate(null);
            }}
            onOpenAdmin={() => openTab('admin')}
          />
        ) : activeTab === 'reception' && canSeeReception ? (
          <ReceptionView
            clinics={clinics}
            onOpenWalkIn={() =>
              setBookingContext({ clinic: null, patient: null, isWalkIn: true })
            }
            onRefreshData={() => refreshDepartmentData()}
          />
        ) : activeTab === 'display' && isCEO ? (
          <WaitingRoomDisplay rooms={rooms} clinics={clinics} />
        ) : activeTab === 'agenda' ? (
          <DayOverview
            mode="agenda"
            clinics={clinics}
            onOpenClinicAtDate={openClinicAtDate}
          />
        ) : activeTab === 'import_csv' && canImportCsv ? (
          <AgendaCsvImport
            clinics={clinics}
            profile={profile}
            departmentName={activeDept?.name || 'Reparto'}
            onImported={() => refreshDepartmentData()}
            onClose={() => openTab('agenda')}
          />
        ) : activeTab === 'queue' ? (
          <div>
            <div className="up-card">
              <h3 style={{ margin: '0 0 4px' }}>Da schedulare ({unscheduled.length})</h3>
              <p className="up-muted">
                Nuovi appuntamenti inseriti dai medici ancora da registrare al CUP in{' '}
                {activeDept?.name || 'reparto'}.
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
                        type="button"
                        className="up-btn primary"
                        style={{ flex: 1, fontSize: 13 }}
                        onClick={() => setQueuePending({ apptId: appt.id, action: 'scheduled' })}
                      >
                        ✓ Segna Schedulato
                      </button>
                      <button
                        type="button"
                        className={`up-btn ${appt.missing_impegnativa ? 'danger' : 'outline'}`}
                        style={{ fontSize: 13 }}
                        onClick={() =>
                          setQueuePending({ apptId: appt.id, action: 'missing_impegnativa' })
                        }
                      >
                        {appt.missing_impegnativa ? 'Impegnativa mancante' : 'Manca impegnativa'}
                      </button>
                    </div>
                  ) : (
                    <div
                      className="up-alert error"
                      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                    >
                      <span>
                        {queuePending.action === 'scheduled'
                          ? 'Confermi di segnare questo paziente come Schedulato?'
                          : appt.missing_impegnativa
                          ? 'Segnare l’impegnativa come presente?'
                          : `Confermi? Verrà inviato un alert al medico: "Devi fare impegnativa per ${
                              appt.clinics?.name || 'Prestazione'
                            } per il sig. ${appt.patient_last_name} ${appt.patient_first_name}".`}
                      </span>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="up-btn primary"
                          style={{ flex: 1, fontSize: 13 }}
                          onClick={() => confirmQueueAction(appt)}
                        >
                          Conferma
                        </button>
                        <button
                          type="button"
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
              <strong>Ruolo:</strong> {profile.role}{' '}
              {isPrimario && !isCEO ? '• Flag Primario attivo' : ''}
              {isCoordinator ? '• Coordinatore Infermieristico' : ''}
            </p>
            <p className="up-muted" style={{ marginBottom: 4 }}>
              <strong>Username:</strong> {profile.username}
            </p>
            <p className="up-muted" style={{ marginBottom: 18 }}>
              <strong>Email:</strong> {profile.email}
            </p>

            {/* Attivazione notifiche sul dispositivo (iPhone PWA / Android / PC) */}
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 12,
                background: '#18181e',
                border: '1px solid #27272e',
                marginBottom: 18,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#f4f4f5' }}>
                    Notifiche e Alert sul dispositivo
                  </div>
                  <div className="up-muted" style={{ fontSize: 12 }}>
                    {notifPermission === 'granted'
                      ? 'Attive: riceverai gli avvisi di impegnative e segnalazioni.'
                      : 'Su iPhone: apri Upoint dall’icona sulla schermata Home e tocca Attiva.'}
                  </div>
                </div>
                <button
                  type="button"
                  className={`up-btn ${notifPermission === 'granted' ? 'success' : 'gold'}`}
                  style={{ padding: '7px 14px', fontSize: 12 }}
                  onClick={handleEnableDeviceNotifications}
                >
                  {notifPermission === 'granted' ? '✓ Notifiche Attive' : '🔔 Attiva Notifiche'}
                </button>
              </div>
              {notifMsg && (
                <div className="up-muted" style={{ fontSize: 12, marginTop: 8, color: '#fde047' }}>
                  {notifMsg}
                </div>
              )}
            </div>

            {isCEO && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: '#18181e',
                  border: '1px solid #27272e',
                  marginBottom: 18,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#f4f4f5' }}>
                    Spia CUP (✓) nella barra superiore
                  </div>
                  <div className="up-muted" style={{ fontSize: 12 }}>
                    Attiva solo se vuoi supportare l&apos;Infermiere Master nella schedulazione.
                  </div>
                </div>
                <button
                  type="button"
                  className={`up-btn ${ceoShowCupBadge ? 'success' : 'outline'}`}
                  style={{ padding: '7px 14px', fontSize: 12 }}
                  onClick={() => setCeoShowCupBadge((v) => !v)}
                >
                  {ceoShowCupBadge ? 'Attiva' : 'Nascosta'}
                </button>
              </div>
            )}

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

            <button type="button" className="up-btn danger full" onClick={handleLogout}>
              Esci da Upoint
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
