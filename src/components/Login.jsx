import React, { useState } from 'react';
import { supabase } from '../services/supabaseClient';
import UpointLogo from './UpointLogo';

export default function Login() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [resetMode, setResetMode] = useState(false);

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

  return (
    <div className="login-page">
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
              <input
                type="password"
                className="up-input"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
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
    </div>
  );
}
