export function triggerHapticTap(durationMs = 14) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(durationMs);
    } catch (_) {
      // Ignora su browser che bloccano la vibrazione
    }
  }
}

export function installGlobalButtonFeedback() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let activeEl = null;
  let clearTimer = null;

  const releaseVisual = () => {
    if (clearTimer) {
      clearTimeout(clearTimer);
      clearTimer = null;
    }
    if (activeEl) {
      activeEl.classList.remove('up-btn-tactile-press');
      activeEl = null;
    }
  };

  const handlePointerDown = (event) => {
    const target = event.target?.closest?.(
      'button, [role="button"], .up-btn, .up-icon-btn, .up-status-pill, .priority-btn, .date-option, .day-pill, .up-back-rooms-btn'
    );

    if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') {
      return;
    }

    releaseVisual();
    activeEl = target;
    target.classList.add('up-btn-tactile-press');

    // Feedback tattile su dispositivi mobili (evita doppio impulso sulla U che ha già il suo)
    if (!target.classList.contains('up-tactile-u-btn')) {
      triggerHapticTap(12);
    }

    clearTimer = setTimeout(() => {
      releaseVisual();
    }, 180);
  };

  const handlePointerUp = () => {
    setTimeout(releaseVisual, 70);
  };

  document.addEventListener('pointerdown', handlePointerDown, { passive: true });
  document.addEventListener('pointerup', handlePointerUp, { passive: true });
  document.addEventListener('pointercancel', releaseVisual, { passive: true });

  return () => {
    releaseVisual();
    document.removeEventListener('pointerdown', handlePointerDown);
    document.removeEventListener('pointerup', handlePointerUp);
    document.removeEventListener('pointercancel', releaseVisual);
  };
}
