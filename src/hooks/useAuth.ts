import { useCallback, useEffect, useRef, useState } from 'react';
import { getSession, logout } from '../lib/auth';
import type { AuthSession } from '../lib/auth';

export function useAuth() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++sequence.current;
    setSession(null); setLoading(true); setError('');
    try {
      const next = await getSession();
      if (sequence.current === current) setSession(next && Date.parse(next.expiresAt) > Date.now() ? next : null);
    } catch (failure) {
      if (sequence.current === current) setError(failure instanceof Error ? failure.message : 'Unable to check your session. Please try again.');
    } finally { if (sequence.current === current) setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); return () => { sequence.current++; }; }, [refresh]);
  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => { setSession(null); void refresh(); }, Math.max(0, Date.parse(session.expiresAt) - Date.now()));
    function checkExpiry() { if (Date.parse(session!.expiresAt) <= Date.now()) { setSession(null); void refresh(); } }
    window.addEventListener('focus', checkExpiry);
    document.addEventListener('visibilitychange', checkExpiry);
    return () => { window.clearTimeout(timer); window.removeEventListener('focus', checkExpiry); document.removeEventListener('visibilitychange', checkExpiry); };
  }, [session, refresh]);
  const signOut = useCallback(async () => {
    const current = ++sequence.current;
    await logout();
    if (sequence.current === current) { setSession(null); setError(''); setLoading(false); }
  }, []);
  const authenticated = useCallback((value: AuthSession) => { sequence.current++; setSession(value); setError(''); setLoading(false); }, []);
  return { session, loading, error, refresh, authenticated, signOut };
}
