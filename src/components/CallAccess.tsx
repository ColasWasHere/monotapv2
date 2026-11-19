import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { AuthError, consumeCallAllowance, getCallAllowance } from '../lib/auth';
import type { AuthUser, CallAllowance, CallLocation } from '../lib/auth';
import { usePalette } from '../hooks/useTheme';

function locate(): Promise<CallLocation> {
  if (!navigator.geolocation) return Promise.resolve({ status: 'unavailable' });
  return new Promise(resolve => {
    const timer = window.setTimeout(() => resolve({ status: 'timeout' }), 4500);
    try {
      navigator.geolocation.getCurrentPosition(position => {
        window.clearTimeout(timer);
        resolve({ status: 'shared', latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy });
      }, error => {
        window.clearTimeout(timer);
        resolve({ status: error.code === 1 ? 'denied' : error.code === 3 ? 'timeout' : 'unavailable' });
      }, { enableHighAccuracy: true, timeout: 4000, maximumAge: 30_000 });
    } catch { window.clearTimeout(timer); resolve({ status: 'unavailable' }); }
  });
}

interface CallAccessState {
  allowance: CallAllowance | null;
  loading: boolean;
  pending: boolean;
  canRetry(number: string): boolean;
  error: string;
  now: number;
  refresh(): Promise<void>;
  consume(number: string): Promise<void>;
}
const CallAccessContext = createContext<CallAccessState | null>(null);

export function CallAccessProvider({ children, account, onSessionExpired }: { children: ReactNode; account?: AuthUser; onSessionExpired(): void }) {
  const [allowance, setAllowance] = useState<CallAllowance | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [retryNumbers, setRetryNumbers] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const offset = useRef(0);
  const sequence = useRef(0);
  const consuming = useRef(false);
  const attempts = useRef(new Map<string, string>());
  const mounted = useRef(true);
  const onExpired = useRef(onSessionExpired);
  const { palette, setPalette } = usePalette();
  const showcase = allowance?.unlimited ?? account?.isTest ?? false;
  const tier = showcase ? 'ultra' : allowance?.tier ?? account?.tier;
  onExpired.current = onSessionExpired;
  useEffect(() => {
    if (tier === 'free' && palette !== 'red') setPalette('red');
  }, [tier, palette, setPalette]);
  const apply = useCallback((value: CallAllowance) => {
    offset.current = value.serverNow - Date.now();
    setNow(value.serverNow); setAllowance(value); setError('');
  }, []);
  const refresh = useCallback(async () => {
    if (consuming.current) return;
    const current = ++sequence.current;
    setLoading(true); setError('');
    try {
      const value = await getCallAllowance();
      if (mounted.current && current === sequence.current) apply(value);
    } catch (failure) {
      if (mounted.current && current === sequence.current) {
        setError(failure instanceof Error ? failure.message : 'Unable to check your call access.');
        if (failure instanceof AuthError && failure.status === 401) onExpired.current();
      }
    } finally { if (mounted.current && current === sequence.current) setLoading(false); }
  }, [apply]);
  useEffect(() => {
    mounted.current = true;
    void refresh();
    const timer = window.setInterval(() => setNow(Date.now() + offset.current), 30_000);
    const onFocus = () => { void refresh(); };
    const onVisibility = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => { mounted.current = false; sequence.current++; window.clearInterval(timer); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onVisibility); };
  }, [refresh]);
  useEffect(() => {
    if (!allowance?.refreshAt) return;
    const timer = window.setTimeout(() => { void refresh(); }, Math.max(0, allowance.refreshAt - Date.now() - offset.current) + 250);
    return () => window.clearTimeout(timer);
  }, [allowance, refresh]);
  const consume = useCallback(async (number: string) => {
    if (consuming.current) throw new Error('Your dialer is already opening.');
    consuming.current = true; ++sequence.current; setLoading(false); setPending(true);
    try {
      const location = await locate();
      if (!mounted.current) throw new Error('Your session changed. Please log in again.');
      // Reuse an unfinished request if its response was lost after the server saved it.
      if (!attempts.current.has(number)) attempts.current.set(number, crypto.randomUUID());
      const value = await consumeCallAllowance(location, attempts.current.get(number)!);
      if (!mounted.current) throw new Error('Your session changed. Please log in again.');
      attempts.current.delete(number);
      setRetryNumbers(Array.from(attempts.current.keys()));
      apply(value);
    } catch (failure) {
      if (mounted.current) {
        if (failure instanceof AuthError && failure.status < 500) attempts.current.delete(number);
        setRetryNumbers(Array.from(attempts.current.keys()));
        if (failure instanceof AuthError && failure.callAccess) apply(failure.callAccess);
        if (failure instanceof AuthError && failure.status === 401) onExpired.current();
        setError(failure instanceof Error ? failure.message : 'Unable to open your dialer.');
      }
      throw failure;
    } finally {
      consuming.current = false;
      if (mounted.current) setPending(false);
    }
  }, [apply]);
  return <CallAccessContext.Provider value={{ allowance, loading, pending, canRetry: number => retryNumbers.includes(number), error, now, refresh, consume }}>{children}</CallAccessContext.Provider>;
}

export function useCallAccess() {
  const value = useContext(CallAccessContext);
  if (!value) throw new Error('Call actions require a signed-in account.');
  return value;
}

export default function CallAccessStatus() {
  const { allowance, loading, error, now, refresh } = useCallAccess();
  const minutes = allowance?.refreshAt ? Math.max(1, Math.ceil((allowance.refreshAt - now) / 60_000)) : 0;
  const wait = minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
  const bonus = allowance?.bonusCalls ?? 0;
  const dailyRemaining = Math.max(0, (allowance?.remaining ?? 0) - bonus);
  return <div className="call-access" aria-label="Daily call access">
    <ShieldCheck size={21} />
    <div><strong role="status">{loading ? 'Checking call access…' : allowance?.unlimited ? 'Unlimited call uses · Ultra showcase' : allowance ? `${dailyRemaining} of ${allowance.limit} call uses available${bonus > 0 ? ` · ${bonus} additional ${bonus === 1 ? 'use' : 'uses'}` : ''}` : 'Call access unavailable'}</strong><p>{allowance?.refreshAt ? `Next refresh in ${wait}. ` : ''}{allowance?.unlimited ? 'Opening the dialer does not reduce your showcase allowance.' : `${allowance?.limit ?? 2} uses every 24 hours. Opening the dialer uses one.`}{bonus > 0 ? ' Additional uses are available after your daily uses.' : ''}</p><p>Calling sends your location to monitoring when you allow access, plus your network IP and approximate area. You can decline location and still call.</p>{error && <p className="form-error" role="alert">{error}</p>}</div>
    {error && <button className="icon-button" aria-label="Retry call access" disabled={loading} onClick={() => void refresh()}><RefreshCw size={19} /></button>}
  </div>;
}
