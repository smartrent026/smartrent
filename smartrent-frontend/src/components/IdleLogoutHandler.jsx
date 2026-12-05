import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  IDLE_TIMEOUT_MS,
  getStoredToken,
  touchActivity,
  isSessionIdleExpired,
  clearStoredAuth
} from '../utils/authStorage';

const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
const THROTTLE_MS = 5000;

export default function IdleLogoutHandler() {
  const navigate = useNavigate();
  const timeoutRef = useRef(null);
  const lastTouchRef = useRef(0);

  useEffect(() => {
    const logoutDueToInactivity = () => {
      if (!getStoredToken()) return;
      clearStoredAuth();
      navigate('/login', {
        replace: true,
        state: { idleMessage: 'You were logged out due to 15 minutes of inactivity.' }
      });
    };

    const resetTimer = (forceTouch = false) => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }

      if (!getStoredToken()) return;

      if (isSessionIdleExpired()) {
        logoutDueToInactivity();
        return;
      }

      const now = Date.now();
      if (forceTouch || now - lastTouchRef.current >= THROTTLE_MS) {
        lastTouchRef.current = now;
        touchActivity();
      }

      timeoutRef.current = setTimeout(logoutDueToInactivity, IDLE_TIMEOUT_MS);
    };

    const handleActivity = () => resetTimer(false);
    const handleAuthChange = () => resetTimer(true);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        resetTimer(false);
      }
    };

    resetTimer(true);

    ACTIVITY_EVENTS.forEach((evt) => window.addEventListener(evt, handleActivity, { passive: true }));
    window.addEventListener('auth-user-updated', handleAuthChange);
    window.addEventListener('storage', handleAuthChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      ACTIVITY_EVENTS.forEach((evt) => window.removeEventListener(evt, handleActivity));
      window.removeEventListener('auth-user-updated', handleAuthChange);
      window.removeEventListener('storage', handleAuthChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [navigate]);

  return null;
}

