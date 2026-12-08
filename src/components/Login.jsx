import React, { useState } from 'react';
import { supabase } from '../services/supabaseClient';
import UpointLogo from './UpointLogo';

const APP_URL = 'https://upoint-urooncologia.vercel.app/';

export default function Login() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [copied, setCopied] = useState(false);

  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=12&data=${encodeURIComponent(APP_URL)}`;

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
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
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
                placeholder="es. gbadano"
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

        {/* COLONNA DESTRA: MOBILE APP PWA & QR CODE */}
        <div className="login-col-right">
          <span className="login-pwa-pill">MOBILE APP • PWA</span>

          <h2 className="login-qr-title">Porta Upoint sul tuo telefono</h2>
          <p className="login-qr-desc">
            Inquadra il codice con la fotocamera per aprire e installare l&apos;app clinica in 10 secondi.
          </p>

          <div className="login-qr-box">
            <img src={qrSrc} alt="QR Code Upoint" />
          </div>

          <div className="login-os-pills">
            <span className="login-os-pill">iOS • Safari</span>
            <span className="login-os-pill">Android • Chrome</span>
          </div>

          <button type="button" className="login-copy-btn" onClick={handleCopyLink}>
            {copied ? '✓ Link copiato!' : 'Copia link app'}
          </button>

          <p className="login-qr-footnote">
            Aggiungi alla schermata Home per accesso immediato a schermo intero senza barra del browser.
          </p>
        </div>
      </div>
    </div>
  );
}
