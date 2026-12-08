import React, { useState, useEffect, useRef } from 'react';

export default function UpointLogo({ size = 'medium', animated = false }) {
  // Fasi animazione: 'initial' (Appointment) -> 'vortex' (Uragano) -> 'final' (Upoint)
  const [phase, setPhase] = useState(animated ? 'initial' : 'final');
  const [cycle, setCycle] = useState(0);
  const timersRef = useRef([]);

  useEffect(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];

    if (!animated) {
      setPhase('final');
      return;
    }

    setPhase('initial');

    const t1 = setTimeout(() => {
      setPhase('vortex');
    }, 850);

    const t2 = setTimeout(() => {
      setPhase('final');
    }, 2250);

    timersRef.current = [t1, t2];

    return () => {
      timersRef.current.forEach(clearTimeout);
    };
  }, [animated, cycle]);

  function handleReplay() {
    if (!animated) return;
    setCycle((c) => c + 1);
  }

  return (
    <div
      className={`up-brand-logo size-${size} ${animated ? 'is-animated' : ''}`}
      onClick={handleReplay}
      title={animated ? 'Clicca per rivedere l’animazione' : 'Upoint'}
    >
      <div className={`up-wordmark phase-${phase}`}>
        {/* Vortice uragano dorato (visibile durante la trasformazione) */}
        {animated && (
          <div className="up-hurricane-layer" aria-hidden="true">
            <svg className="up-hurricane-svg" viewBox="0 0 120 120">
              <defs>
                <radialGradient id="upVortexGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#fde047" stopOpacity="0.55" />
                  <stop offset="55%" stopColor="#eab308" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#ca8a04" stopOpacity="0" />
                </radialGradient>
              </defs>
              <circle cx="60" cy="60" r="54" fill="url(#upVortexGlow)" />
              <path
                d="M60 12 C90 12, 108 36, 104 64 C100 90, 76 106, 50 102 C28 98, 16 78, 20 56 C24 38, 40 26, 58 28 C74 30, 84 44, 80 60 C77 72, 65 80, 54 77"
                fill="none"
                stroke="#facc15"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <path
                d="M60 22 C82 22, 96 40, 92 62 C88 82, 70 94, 52 90 C36 86, 26 72, 30 56 C33 43, 45 35, 58 37"
                fill="none"
                stroke="#fef08a"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray="14 8"
              />
              <circle cx="26" cy="36" r="2.2" fill="#fde047" />
              <circle cx="95" cy="42" r="2" fill="#facc15" />
              <circle cx="88" cy="86" r="2.4" fill="#fef08a" />
              <circle cx="32" cy="82" r="1.8" fill="#facc15" />
            </svg>
          </div>
        )}

        {/* Prefisso iniziale "Ap" in giallo oro che viene risucchiato */}
        {animated && (
          <span className="up-piece-ap" aria-hidden={phase === 'final'}>
            Ap
          </span>
        )}

        {/* Lettera "U" maiuscola dorata che emerge dall'occhio del ciclone */}
        <span className="up-piece-u">U</span>

        {/* Nucleo centrale "point" in bianco corsivo */}
        <span className="up-piece-point">point</span>

        {/* Suffisso finale "ment" in bianco che viene spazzato via */}
        {animated && (
          <span className="up-piece-ment" aria-hidden={phase === 'final'}>
            ment
          </span>
        )}
      </div>
    </div>
  );
}
