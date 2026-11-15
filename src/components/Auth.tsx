import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole, ShieldCheck } from 'lucide-react';
import Brand from './Brand';
import { ThemeToggle } from './ThemeToggle';
import { ALLOWED_EMAIL_DOMAIN, isSchoolEmail, login, normalizeSchoolEmail, signup } from '../lib/auth';
import type { AuthSession } from '../lib/auth';

export default function Auth({ mode, onAuthenticated }: { mode: 'login' | 'signup'; onAuthenticated(session: AuthSession): void }) {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const hintId = useId();
  useEffect(() => { sequence.current++; setError(''); setPassword(''); setVisible(false); setBusy(false); }, [mode]);
  useEffect(() => () => { sequence.current++; }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    const email = normalizeSchoolEmail(username);
    if (!isSchoolEmail(email)) { setError('Enter your school username, such as valencia.447728.'); return; }
    if (mode === 'signup' && !name.trim()) { setError('Enter your name to create your account.'); return; }
    const current = ++sequence.current;
    setBusy(true);
    try {
      const session = mode === 'login' ? await login(email, password) : await signup(name, email, password);
      if (sequence.current === current) onAuthenticated(session);
    } catch (failure) {
      if (sequence.current === current) setError(failure instanceof Error ? failure.message : 'Please try again.');
    } finally { if (sequence.current === current) setBusy(false); }
  }

  return <main className="auth-page">
    <header className="auth-brand"><Brand /><div className="theme-header-actions"><ThemeToggle /><a href="#" className="text-link"><ArrowLeft size={16} /> Back to home</a></div></header>
    <div className="auth-layout">
      <section className="auth-story"><p className="eyebrow">FOR YOUR EVERYDAY</p><h1>Your people.<br /><span>Within reach.</span></h1><p>Your school account. Your trusted circle. A little peace of mind, wherever the day takes you.</p><div className="auth-help"><ShieldCheck size={22} /><span>Contacts stay on this device.<br />Two call-button uses every 24 hours.</span></div><div className="auth-orbit" aria-hidden="true"><span /><span /><span /></div></section>
      <section className="auth-card" aria-label={mode === 'login' ? 'Log in' : 'Sign up'}>
        <nav className="auth-tabs" aria-label="Account"><a href="#/login" aria-current={mode === 'login' ? 'page' : undefined}>Log in</a><a href="#/signup" aria-current={mode === 'signup' ? 'page' : undefined}>Sign up</a></nav>
        <span className="privacy-icon"><LockKeyhole size={25} /></span>
        <h2>{mode === 'login' ? 'Welcome back.' : 'A little peace of mind.'}</h2>
        <p className="muted">{mode === 'login' ? 'Your school username and password are all you need.' : 'Create your Monotap account with your school username.'}</p>
        <form className="auth-form" onSubmit={submit} aria-busy={busy}>
          {mode === 'signup' && <label className="auth-field">Name<input name="name" autoComplete="name" value={name} onChange={e => setName(e.target.value)} maxLength={80} required disabled={busy} placeholder="Your unique account name" aria-describedby="account-name-hint" /></label>}
          {mode === 'signup' && <p className="field-hint" id="account-name-hint">Choose an account name that no one else uses.</p>}
          <label className="auth-field">School username<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={e => setUsername(e.target.value)} maxLength={254} required disabled={busy} placeholder="valencia.447728" aria-describedby={hintId} /><span className="auth-domain">@{ALLOWED_EMAIL_DOMAIN}</span></label>
          <p className="field-hint" id={hintId}>We add your school domain for you. You can also paste your full school email.</p>
          <label className="auth-field">Password<span className="auth-password"><input type={visible ? 'text' : 'password'} name="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} minLength={8} maxLength={128} required disabled={busy} placeholder="At least 8 characters" /><button className="icon-button" type="button" disabled={busy} onClick={() => setVisible(v => !v)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff size={19} /> : <Eye size={19} />}</button></span></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button primary full-width" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}<ArrowRight size={18} /></button>
        </form>
        <p className="auth-help"><LockKeyhole size={16} /><span>Your account stays signed in on this device. Use your device lock to keep it private.</span></p>
      </section>
    </div>
  </main>;
}

export function AuthLoading({ error, onRetry }: { error?: string; onRetry(): void }) {
  return <main className="auth-page auth-loading"><div className="theme-header-actions"><Brand /><ThemeToggle /></div><section className="auth-card"><h1>{error ? 'Let’s reconnect.' : 'Opening Monotap'}</h1><p className="muted" role={error ? 'alert' : 'status'}>{error || 'Checking your secure session…'}</p>{error && <button className="button primary" onClick={onRetry}>Try again <ArrowRight size={18} /></button>}</section></main>;
}
