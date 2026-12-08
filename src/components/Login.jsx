import React, { useState } from 'react';
import { supabase } from '../services/supabaseClient';
import UpointLogo from './UpointLogo';

const APP_URL = 'https://upoint-urooncologia.vercel.app/';

export default function Login() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [copied, setCopied] = useState(false);

  async function resolveEmail(rawInput) {
    const clean = rawInput.trim();
    if (!clean) return null;
    if (clean.includes('@')) return clean.toLowerCase();

    const { data, error: rpcError } = await supabase.rpc('get_email_by_username', {
      p_username: clean,
    });
    if (rpcError || !data) return null;
    return data;
  }

  async function handleLogin(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);

    try {
      const email = await resolveEmail(identifier);
      if (!email) {
        setError('Username o email non trovato.');
        setLoading(false);
        return;
      }

      const { error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (authError) {
        setError('Credenziali non valide. Riprova.');
      }
    } catch {
      setError('Errore di connessione. Riprova tra un attimo.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);

    try {
      const email = await resolveEmail(identifier);
      if (!email) {
        setError('Inserisci uno username o un indirizzo email valido.');
        setLoading(false);
        return;
      }

      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });

      if (resetError) {
        setError('Impossibile inviare il link. Riprova più tardi.');
      } else {
        setMessage(`Link di recupero inviato a ${email}. Controlla la posta.`);
      }
    } catch {
      setError('Errore durante il recupero password.');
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

  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=12&data=${encodeURIComponent(APP_URL)}`;

  return (
    <div className="login-page">
      <div className="login-layout">
        {/* COLONNA SINISTRA: ACCESSO */}
        <div className="login-card">
          <div className="login-brand">
            <UpointLogo size="large" />
            <p>Gestione Ambulatori</p>
          </div>

          {!resetMode ? (
            <form onSubmit={handleLogin} className="up-form">
              <label className="up-label">
                Username o Email
                <input
                  type="text"
                  className="up-input"
                  placeholder="es. gbadano"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                />
              </label>

              <label className="up-label">
                Password
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="up-input"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    style={{ paddingRight: 46 }}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Nascondi password' : 'Mostra password'}
                    style={{
                      position: 'absolute',
                      right: 10,
                      background: 'none',
                      border: 'none',
                      color: '#9ca3af',
                      cursor: 'pointer',
                      fontSize: 13,
                      fontWeight: 600,
                      padding: '4px 6px',
                    }}
                  >
                    {showPassword ? 'Nascondi' : 'Mostra'}
                  </button>
                </div>
              </label>

              {error && <div className="up-alert error">{error}</div>}
              {message && <div className="up-alert success">{message}</div>}

              <button type="submit" className="up-btn primary full" disabled={loading}>
                {loading ? 'Accesso in corso...' : 'Accedi'}
              </button>

              <button
                type="button"
                className="up-link-btn"
                onClick={() => {
                  setResetMode(true);
                  setError('');
                  setMessage('');
                }}
              >
                Password dimenticata?
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetPassword} className="up-form">
              <p className="up-muted">
                Inserisci il tuo <strong>username</strong> o la tua <strong>email</strong>: ti invieremo il link per impostare una nuova password.
              </p>
              <label className="up-label">
                Username o Email
                <input
                  type="text"
                  className="up-input"
                  placeholder="es. gbadano"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                />
              </label>

              {error && <div className="up-alert error">{error}</div>}
              {message && <div className="up-alert success">{message}</div>}

              <button type="submit" className="up-btn primary full" disabled={loading}>
                {loading ? 'Invio...' : 'Invia link di recupero'}
              </button>

              <button
                type="button"
                className="up-link-btn"
                onClick={() => {
                  setResetMode(false);
                  setError('');
                  setMessage('');
                }}
              >
                Torna al login
              </button>
            </form>
          )}
        </div>

        {/* COLONNA DESTRA (SOLO DESKTOP): QR CODE ENTERPRISE */}
        <aside className="login-qr-panel">
          <span className="qr-eyebrow">Mobile App • PWA</span>
          <h2 className="qr-title">Porta Upoint sul tuo telefono</h2>
          <p className="qr-subtitle">
            Inquadra il codice con la fotocamera per aprire e installare l&apos;app clinica in 10 secondi.
          </p>

          <div className="qr-frame">
            <img src={qrSrc} alt="QR Code Upoint" />
          </div>

          <div className="qr-platforms">
            <span className="qr-pill">iOS • Safari</span>
            <span className="qr-pill">Android • Chrome</span>
          </div>

          <button
            type="button"
            className="up-btn outline"
            style={{ fontSize: 13, padding: '8px 16px' }}
            onClick={handleCopyLink}
          >
            {copied ? '✓ Link copiato' : 'Copia link app'}
          </button>

          <p className="qr-footnote">
            Aggiungi alla schermata Home per accesso immediato a schermo intero senza barra del browser.
          </p>
        </aside>
      </div>
    </div>
  );
}
