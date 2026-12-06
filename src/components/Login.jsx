import { useState } from 'react';
import { loginWithUsername } from '../services/authService';

const inputStyle = {
  width: '100%',
  height: '48px',
  padding: '0 12px',
  borderRadius: '8px',
  border: '1px solid var(--border-color)',
  backgroundColor: 'var(--bg-card)',
  color: 'var(--text-primary)',
  fontSize: '16px',
  marginBottom: '12px',
};

export default function Login({ onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const profile = await loginWithUsername(username, password);
      onLoginSuccess(profile);
    } catch (err) {
      setError('Credenziali non valide. Riprova.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: '400px', margin: '60px auto', padding: '0 16px' }}>
      <h1 style={{ marginBottom: '6px' }}>Upoint</h1>
      <p style={{ color: 'var(--text-secondary)', marginTop: 0, marginBottom: '24px' }}>
        Accedi con le tue credenziali di reparto
      </p>

      <form onSubmit={handleSubmit}>
        <input
          type="text"
          name="username"
          autoComplete="username"
          placeholder="Username (es. m.rossi)"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          style={inputStyle}
        />
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          style={inputStyle}
        />

        {error && (
          <div style={{ color: '#ef4444', fontSize: '14px', marginBottom: '12px' }}>
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          style={{
            width: '100%',
            height: '48px',
            borderRadius: '8px',
            border: 'none',
            backgroundColor: 'var(--btn-primary-bg)',
            color: 'var(--btn-primary-text)',
            fontSize: '16px',
            fontWeight: '700',
            cursor: 'pointer',
          }}
        >
          {loading ? 'Accesso in corso...' : 'Entra'}
        </button>
      </form>
    </div>
  );
}
