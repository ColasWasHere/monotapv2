import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import Brand from './Brand';
import { ThemeToggle } from './ThemeToggle';
import { ALLOWED_EMAIL_DOMAIN, getCapabilities, isAccountEmail, isEmailChallenge, login, normalizeSchoolEmail, requestEmailLogin, resendEmailCode, signup, verifyEmailCode } from '../lib/auth';
import type { AuthCapabilities, AuthResult, AuthSession, EmailChallenge } from '../lib/auth';
import '../auth.css';

const gradeYears = ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12', 'College · 1st year', 'College · 2nd year', 'College · 3rd year', 'College · 4th year', 'College · 5th year', 'Other'];

export default function Auth({ mode, onAuthenticated }: { mode: 'login' | 'signup'; onAuthenticated(session: AuthSession): void }) {
  const [name, setName] = useState('');
  const [gradeYear, setGradeYear] = useState('');
  const [section, setSection] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [method, setMethod] = useState<'email' | 'password'>('password');
  const [capabilities, setCapabilities] = useState<AuthCapabilities | null>(null);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState<EmailChallenge | null>(null);
  const [code, setCode] = useState('');
  const [now, setNow] = useState(Date.now());
  const sequence = useRef(0);
  const selectedMethod = useRef(false);
  const hintId = useId();
  const codeRef = useRef<HTMLInputElement>(null);
  const emailReady = capabilities?.email === true;

  useEffect(() => {
    let active = true;
    getCapabilities().then(value => {
      if (!active) return;
      setCapabilities(value);
      if (value.email && !selectedMethod.current) setMethod('email');
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  useEffect(() => { sequence.current++; setError(''); setMessage(''); setPassword(''); setCode(''); setChallenge(null); setVisible(false); setBusy(false); }, [mode]);
  useEffect(() => () => { sequence.current++; }, []);
  useEffect(() => {
    if (!challenge) return;
    codeRef.current?.focus();
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [challenge]);

  function acceptResult(result: AuthResult) {
    if (isEmailChallenge(result)) { setChallenge(result); setCode(''); setPassword(''); setMessage('A verification code has been sent. Check your inbox and junk folder.'); }
    else onAuthenticated(result);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(''); setMessage('');
    const email = normalizeSchoolEmail(username);
    if (!challenge && !isAccountEmail(email)) { setError('Enter your STI school email or a Gmail address. A short school username also works.'); return; }
    if (mode === 'signup' && !challenge && (!name.trim() || !gradeYear || !section.trim())) { setError('Add your full name, grade or year level, and current section.'); return; }
    if (challenge && !/^\d{6}$/.test(code)) { setError('Enter the six-digit code from your email.'); return; }
    selectedMethod.current = true;
    const current = ++sequence.current;
    setBusy(true);
    try {
      const result = challenge ? await verifyEmailCode(challenge.challengeId, code) : mode === 'signup' ? await signup(name, email, password, gradeYear, section.trim()) : method === 'email' ? await requestEmailLogin(email) : await login(email, password);
      if (sequence.current === current) acceptResult(result);
    } catch (failure) { if (sequence.current === current) setError(failure instanceof Error ? failure.message : 'Please try again.'); }
    finally { if (sequence.current === current) setBusy(false); }
  }
  async function resend() {
    if (!challenge || busy || now < challenge.resendAt) return;
    const current = ++sequence.current;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await resendEmailCode(challenge.challengeId);
      if (sequence.current === current) { setChallenge(result); setCode(''); setMessage('A new code has been sent. Use the latest email.'); }
    } catch (failure) { if (sequence.current === current) setError(failure instanceof Error ? failure.message : 'The code could not be sent. Please try again.'); }
    finally { if (sequence.current === current) setBusy(false); }
  }
  function chooseMethod(value: 'email' | 'password') { selectedMethod.current = true; setMethod(value); setError(''); setMessage(''); }
  const resendSeconds = challenge ? Math.max(0, Math.ceil((challenge.resendAt - now) / 1000)) : 0;
  const expired = challenge ? now >= challenge.expiresAt : false;

  return <main className="auth-page">
    <header className="auth-brand"><Brand /><div className="theme-header-actions"><ThemeToggle /><a href="#" className="text-link"><ArrowLeft size={16} /> Back to home</a></div></header>
    <div className="auth-layout">
      <section className="auth-story"><h1>Your people.<br /><span>Within reach.</span></h1><div className="auth-help"><ShieldCheck size={22} /><span>STI College Ortigas-Cainta.<br />Your trusted contact, one tap away.</span></div></section>
      <section className="auth-card" aria-label={mode === 'login' ? 'Log in' : 'Sign up'}>
        <nav className="auth-tabs" aria-label="Account"><a href="#/login" aria-current={mode === 'login' ? 'page' : undefined}>Log in</a><a href="#/signup" aria-current={mode === 'signup' ? 'page' : undefined}>Sign up</a></nav>
        <span className="privacy-icon">{challenge ? <Mail size={25} /> : <LockKeyhole size={25} />}</span>
        <h2>{challenge ? 'Check your email.' : mode === 'login' ? 'Welcome back.' : 'A little peace of mind.'}</h2>
        <p className="muted">{challenge ? <>Enter the six-digit code sent to <strong className="auth-code-email">{challenge.email}</strong>.</> : mode === 'login' ? 'Sign in with your school email or Gmail account.' : 'Create your student account and verify your email.'}</p>
        {mode === 'signup' && <ol className="auth-progress" aria-label="Signup progress"><li aria-current={!challenge ? 'step' : undefined}><span>{challenge ? <Check size={13} /> : '1'}</span> Student details</li><li aria-current={challenge ? 'step' : undefined}><span>2</span> Verify email</li></ol>}
        {mode === 'login' && !challenge && <div className="auth-methods" role="tablist" aria-label="Sign-in method"><button type="button" role="tab" aria-selected={method === 'email'} onClick={() => chooseMethod('email')} disabled={busy}>Email a code</button><button type="button" role="tab" aria-selected={method === 'password'} onClick={() => chooseMethod('password')} disabled={busy}>Use password</button></div>}
        {!challenge && capabilities && !emailReady && <p className="auth-availability">Email codes are awaiting sender setup. Password access is available.</p>}
        <form className="auth-form" onSubmit={submit} aria-busy={busy}>
          {challenge ? <><label className="auth-field">Verification code<input ref={codeRef} type="text" name="code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} maxLength={6} pattern="[0-9]{6}" required disabled={busy} className="auth-code-input" placeholder="000000" /></label><p className="field-hint">{expired ? 'This code has expired. Request a new one below.' : `Your code expires at ${new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(challenge.expiresAt)}.`}</p></> : <>
            {mode === 'signup' && <><label className="auth-field">Full name<input name="name" autoComplete="name" value={name} onChange={event => setName(event.target.value)} maxLength={80} required disabled={busy} placeholder="First name and last name" /></label><div className="auth-student-fields"><label className="auth-field">Grade / year level<select name="gradeYear" value={gradeYear} onChange={event => setGradeYear(event.target.value)} required disabled={busy}><option value="">Select your grade or year</option>{gradeYears.map(value => <option key={value} value={value}>{value}</option>)}</select></label><label className="auth-field">Section<input name="section" aria-label="Section" aria-describedby="student-section-hint" value={section} onChange={event => setSection(event.target.value)} maxLength={60} required disabled={busy} placeholder="ex: MAWD 2-102" /><span id="student-section-hint" className="field-hint">Use your current class section.</span></label></div></>}
            <label className="auth-field">School username<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={event => setUsername(event.target.value)} maxLength={254} required disabled={busy} placeholder={`your.name@${ALLOWED_EMAIL_DOMAIN}`} aria-describedby={hintId} /></label>
            <p className="field-hint" id={hintId}>Use your school email, short school username, or full Gmail address. School codes arrive in Outlook.</p>
            {(mode === 'signup' || method === 'password') && <label className="auth-field">Password<span className="auth-password"><input type={visible ? 'text' : 'password'} name="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={event => { selectedMethod.current = true; setPassword(event.target.value); }} minLength={mode === 'signup' ? 8 : undefined} maxLength={128} required disabled={busy} placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your account password'} /><button className="icon-button" type="button" disabled={busy} onClick={() => setVisible(value => !value)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff size={19} /> : <Eye size={19} />}</button></span></label>}
          </>}
          {error && <p className="form-error" role="alert">{error}</p>}
          {message && <p className="auth-code-message" role="status">{message}</p>}
          <button className="button primary full-width" type="submit" disabled={busy || (Boolean(challenge) && expired) || (!challenge && mode === 'login' && method === 'email' && capabilities !== null && !emailReady)}>{busy ? 'Please wait…' : challenge ? 'Verify & continue' : mode === 'signup' ? emailReady ? 'Continue to verification' : 'Create account' : method === 'email' ? 'Send verification code' : 'Log in'}<ArrowRight size={18} /></button>
        </form>
        {challenge && <div className="auth-code-actions"><button type="button" className="text-link" disabled={busy || resendSeconds > 0} onClick={() => void resend()}>{resendSeconds > 0 ? `Resend in ${resendSeconds}s` : 'Resend code'}</button><button type="button" className="text-link" disabled={busy} onClick={() => { sequence.current++; setChallenge(null); setCode(''); setError(''); setMessage(''); }}>Change email</button></div>}
        <p className="auth-help"><LockKeyhole size={16} /><span>{challenge ? 'Keep your verification code private. Monotap will never ask you to share it.' : 'Your account stays signed in on this device. Use your device lock to keep it private.'}</span></p>
      </section>
    </div>
  </main>;
}

export function AuthLoading({ error, onRetry }: { error?: string; onRetry(): void }) {
  return <main className="auth-page auth-loading"><div className="theme-header-actions"><Brand /><ThemeToggle /></div><section className="auth-card"><h1>{error ? 'Let’s reconnect.' : 'Opening Monotap'}</h1><p className="muted" role={error ? 'alert' : 'status'}>{error || 'Checking your secure session…'}</p>{error && <button className="button primary" onClick={onRetry}>Try again <ArrowRight size={18} /></button>}</section></main>;
}
