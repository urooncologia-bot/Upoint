import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabaseClient';
import UpointLogo from './UpointLogo';

const APP_URL =
  typeof window !== 'undefined' && window.location?.origin
    ? `${window.location.origin}/`
    : 'https://upoint-zeta.vercel.app/';

function detectMobileInstallState() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { isAppleMobile: false, isSafari: false, isStandalone: false };
  }

  const ua = navigator.userAgent || '';
  const isAppleMobile =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const isSafari =
    isAppleMobile &&
    /Safari/.test(ua) &&
    !/CriOS|FxiOS|OPiOS|EdgiOS|WhatsApp|FBAN|FBAV|Instagram/.test(ua);

  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator.standalone === true;

  return { isAppleMobile, isSafari, isStandalone };
}

export default function Login() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [copied, setCopied] = useState(false);

  const [deviceInfo, setDeviceInfo] = useState({
    isAppleMobile: false,
    isSafari: false,
    isStandalone: false,
  });
  const [showAppleGuide, setShowAppleGuide] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState(null);

  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=12&data=${encodeURIComponent(APP_URL)}`;

  useEffect(() => {
    const info = detectMobileInstallState();
    setDeviceInfo(info);
    if (info.isAppleMobile && !info.isStandalone) {
      setShowAppleGuide(true);
    }

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  async function resolveEmail(rawInput) {
    const clean = rawInput.trim();
    if (!clean) return '';
    if (clean.includes('@')) return clean.toLowerCase();

    // 1. Ricerca sicura tramite funzione RPC (bypassa il blocco RLS pre-login)
    const { data: rpcEmail } = await supabase.rpc('get_login_email', {
      p_identifier: clean,
    });
    if (rpcEmail) return String(rpcEmail).trim().toLowerCase();

    // 2. Fallback su tabella profiles
    const { data } = await supabase
      .from('profiles')
      .select('email')
      .ilike('username', clean)
      .maybeSingle();

    if (data?.email) return data.email.trim().toLowerCase();
    return `${clean.toLowerCase()}@upoint.local`;
  }

  async function handleLogin(e) {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);

    try {
      const emailToUse = await resolveEmail(identifier);
      const { error } = await supabase.auth.signInWithPassword({
        email: emailToUse,
        password,
      });

      if (error) {
        setErrorMsg('Credenziali non valide. Controlla username/email e password.');
      }
    } catch {
      setErrorMsg('Errore di connessione. Riprova tra qualche istante.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    setErrorMsg('');
    setInfoMsg('');
    if (!identifier.trim()) {
      setErrorMsg('Inserisci prima il tuo Username o la tua Email per recuperare la password.');
      return;
    }

    setLoading(true);
    try {
      const emailToUse = await resolveEmail(identifier);

      if (!emailToUse || emailToUse.endsWith('.local')) {
        setErrorMsg(
          'Questo utente non ha un indirizzo email reale associato. Chiedi al Referente di reparto di reimpostare la password.'
        );
        setLoading(false);
        return;
      }

      const { error } = await supabase.auth.resetPasswordForEmail(emailToUse, {
        redirectTo: window.location.origin,
      });
      if (error) {
        setErrorMsg('Impossibile inviare il link di recupero. Verifica lo username o contatta il Referente.');
      } else {
        setInfoMsg(`Link di reimpostazione inviato all'indirizzo associato (${emailToUse}).`);
      }
    } catch {
      setErrorMsg('Errore durante la richiesta di recupero password.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(APP_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  async function handleAndroidInstall() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  }

  return (
    <div className="login-page">
      <div className="login-split-card">
        {/* COLONNA SINISTRA: LOGO ANIMATO + ACCESSO */}
        <div className="login-col-left">
          <div className="login-brand-head">
            <UpointLogo size="large" animated />
            <div className="login-brand-sub">GESTIONE AMBULATORI</div>
          </div>

          <form onSubmit={handleLogin} className="login-form">
            <label className="login-label">
              Username o Email
              <input
                type="text"
                className="login-input"
                placeholder="User/e-mail"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoComplete="username"
                required
              />
            </label>

            <label className="login-label">
              Password
              <div className="login-pwd-wrap">
                <input
                  type={showPwd ? 'text' : 'password'}
                  className="login-input"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="login-pwd-toggle"
                  onClick={() => setShowPwd((v) => !v)}
                >
                  {showPwd ? 'Nascondi' : 'Mostra'}
                </button>
              </div>
            </label>

            {errorMsg && <div className="up-alert error">{errorMsg}</div>}
            {infoMsg && <div className="up-alert success">{infoMsg}</div>}

            <button type="submit" className="login-btn-gold" disabled={loading}>
              {loading ? 'Accesso in corso...' : 'Accedi'}
            </button>

            <button
              type="button"
              className="login-forgot-link"
              onClick={handleForgotPassword}
              disabled={loading}
            >
              Password dimenticata?
            </button>
          </form>
        </div>

        {/* COLONNA DESTRA: MOBILE APP PWA, GUIDA APPLE iOS & QR CODE */}
        <div className="login-col-right">
          <span className="login-pwa-pill">MOBILE APP • PWA</span>

          <h2 className="login-qr-title">Porta Upoint sul tuo telefono</h2>

          {/* GUIDA DEDICATA PER IPHONE / IPAD (APPLE) */}
          {showAppleGuide && !deviceInfo.isStandalone && (
            <div
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '14px 16px',
                borderRadius: 16,
                background: 'rgba(250, 204, 21, 0.08)',
                border: '1px solid rgba(250, 204, 21, 0.45)',
                marginBottom: 16,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 8,
                }}
              >
                <strong style={{ color: '#facc15', fontSize: 14 }}>
                  Come installare su iPhone / iPad
                </strong>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: '#facc15',
                    color: '#09090b',
                  }}
                >
                  iOS
                </span>
              </div>

              {!deviceInfo.isSafari && (
                <div
                  style={{
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'rgba(239, 68, 68, 0.16)',
                    border: '1px solid rgba(248, 113, 113, 0.45)',
                    color: '#fca5a5',
                    fontSize: 12,
                    marginBottom: 10,
                    lineHeight: 1.4,
                  }}
                >
                  Attenzione: stai aprendo la pagina fuori da <strong>Safari</strong>. Copia il link qui sotto e aprilo in <strong>Safari</strong> per installare l&apos;icona.
                </div>
              )}

              <ol
                style={{
                  margin: 0,
                  paddingLeft: 18,
                  color: '#e4e4e7',
                  fontSize: 13,
                  lineHeight: 1.55,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <li>
                  Assicurati di essere in <strong>Safari</strong> (se hai aperto il QR dalla fotocamera, tocca l&apos;icona <strong>bussola Safari</strong> in basso a destra).
                </li>
                <li>
                  Tocca il pulsante{' '}
                  <strong style={{ color: '#facc15' }}>Condividi</strong>{' '}
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '1px 6px',
                      borderRadius: 6,
                      background: '#18181d',
                      border: '1px solid #3f3f46',
                      fontWeight: 800,
                    }}
                  >
                    □↑
                  </span>{' '}
                  nella barra in basso (o in alto su iPad).
                </li>
                <li>
                  Scorri verso il basso e tocca{' '}
                  <strong style={{ color: '#facc15' }}>
                    &quot;Aggiungi alla schermata Home&quot;
                  </strong>{' '}
                  → <strong>Aggiungi</strong>.
                </li>
              </ol>
            </div>
          )}

          {/* PULSANTE DIRETTO PER ANDROID / CHROME SE SUPPORTATO */}
          {deferredPrompt && !deviceInfo.isStandalone && (
            <button
              type="button"
              className="login-btn-gold"
              style={{ marginBottom: 14, maxWidth: 280 }}
              onClick={handleAndroidInstall}
            >
              ⬇ Installa Upoint sul telefono
            </button>
          )}

          {!showAppleGuide && (
            <p className="login-qr-desc">
              Inquadra il codice con la fotocamera per aprire e installare l&apos;app clinica in 10 secondi.
            </p>
          )}

          {!deviceInfo.isAppleMobile && (
            <div className="login-qr-box">
              <img src={qrSrc} alt="QR Code Upoint" />
            </div>
          )}

          <div className="login-os-pills">
            <button
              type="button"
              className="login-os-pill"
              style={{
                cursor: 'pointer',
                borderColor: showAppleGuide ? '#facc15' : '#2a2a32',
                color: showAppleGuide ? '#facc15' : '#e4e4e7',
              }}
              onClick={() => setShowAppleGuide((v) => !v)}
            >
              iOS • Safari {showAppleGuide ? '▲' : '▼'}
            </button>
            <span className="login-os-pill">Android • Chrome</span>
          </div>

          <button type="button" className="login-copy-btn" onClick={handleCopyLink}>
            {copied ? '✓ Link copiato! Incollalo in Safari' : 'Copia link app'}
          </button>

          <p className="login-qr-footnote">
            Aggiungi alla schermata Home per accesso immediato a schermo intero senza barra del browser.
          </p>
        </div>
      </div>
    </div>
  );
}
