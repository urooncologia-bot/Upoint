import { useEffect, useState } from 'react';

export default function Header({ role = 'medico', onLogout }) {
  const [theme, setTheme] = useState(() => localStorage.getItem('upoint_theme') || 'light');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('upoint_theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'anthracite' : 'light'));
  };

  return (
    <header
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '12px 16px',
        borderBottom: '1px solid var(--border-color)',
        backgroundColor: 'var(--bg-main)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <strong style={{ fontSize: '18px' }}>Upoint</strong>
        <span
          style={{
            fontSize: '12px',
            padding: '2px 8px',
            borderRadius: '12px',
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            textTransform: 'capitalize',
          }}
        >
          {role}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <button
          type="button"
          onClick={toggleTheme}
          style={{
            height: '36px',
            padding: '0 10px',
            borderRadius: '8px',
            border: '1px solid var(--border-color)',
            backgroundColor: 'var(--bg-card)',
            color: 'var(--text-primary)',
            cursor: 'pointer',
            fontSize: '13px',
          }}
        >
          {theme === 'light' ? 'Antracite' : 'Bianco'}
        </button>

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            style={{
              height: '36px',
              padding: '0 10px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'transparent',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              fontSize: '13px',
            }}
          >
            Esci
          </button>
        )}
      </div>
    </header>
  );
}
