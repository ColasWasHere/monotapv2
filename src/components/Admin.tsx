import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Activity, ArrowLeft, Clock3, Database, Gift, LockKeyhole, MapPin, RefreshCw, Search, ShieldCheck, UsersRound } from 'lucide-react';
import { AuthError, getAdminDashboard, getAdminUsers, getCallLocations, getDatabaseSection, grantCalls, grantCallsByEmail, revokeUserSessions, setUserTier } from '../lib/auth';
import type { AdminDashboard, AdminUser, AuthUser } from '../lib/auth';
import Modal from './Modal';
import '../admin.css';

const dateTime = (value: number) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Singapore' }).format(value);
type Tier = 'free' | 'pro' | 'ultra';
type LocationReport = Awaited<ReturnType<typeof getCallLocations>>['locations'][number];
const databaseSections = [['accounts', 'Accounts'], ['calls', 'Call access'], ['balances', 'Call balances'], ['sessions', 'Sessions'], ['audit', 'Admin activity'], ['subscriptions', 'Subscriptions'], ['locations', 'Location reports'], ['rate-limits', 'Rate limits'], ['challenges', 'Email verification'], ['legacy-access', 'Previous call access']] as const;

export function AdminDenied() {
  return <main className="app-main admin-denied"><LockKeyhole size={36} /><h1>Admin access only.</h1><p className="muted">An administrator or monitoring account is required to open this dashboard.</p><a className="button primary" href="#/app"><ArrowLeft size={17} /> Back to Monotap</a></main>;
}

export default function Admin({ account, onSessionExpired }: { account: AuthUser; onSessionExpired(): void }) {
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [locations, setLocations] = useState<LocationReport[]>([]);
  const [locationError, setLocationError] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const [status, setStatus] = useState('');
  const [action, setAction] = useState<{ kind: 'grant' | 'revoke' | 'tier'; user: AdminUser } | { kind: 'email' } | null>(null);
  const [grantEmail, setGrantEmail] = useState('');
  const [tier, setTier] = useState<Tier>('free');
  const [amount, setAmount] = useState('2');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const sequence = useRef(0);
  const searchSequence = useRef(0);
  const mounted = useRef(true);
  const isAdmin = account.role === 'admin';

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; sequence.current++; searchSequence.current++; }; }, []);

  const handleFailure = useCallback((failure: unknown) => {
    if (!mounted.current) return;
    if (failure instanceof AuthError && (failure.status === 401 || failure.status === 403)) {
      sequence.current++; searchSequence.current++;
      setDashboard(null); setUsers([]); setLocations([]); setAction(null); setDenied(true); setError('');
      if (failure.status === 401) onSessionExpired();
    } else setError(failure instanceof Error ? failure.message : 'Unable to load admin tools. Please try again.');
  }, [onSessionExpired]);

  const refresh = useCallback(async () => {
    const current = ++sequence.current;
    searchSequence.current++;
    setLoading(true); setError('');
    try {
      const [nextDashboard, nextUsers] = await Promise.all([getAdminDashboard(), getAdminUsers()]);
      if (mounted.current && sequence.current === current) { setDashboard(nextDashboard); setUsers(nextUsers.users); setDenied(false); setQuery(''); }
    } catch (failure) { if (sequence.current === current) handleFailure(failure); }
    finally { if (mounted.current && sequence.current === current) setLoading(false); }
  }, [handleFailure]);
  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    if (!dashboard || denied) return;
    let active = true;
    let pending = false;
    async function loadLocations() {
      if (pending || document.visibilityState === 'hidden') return;
      pending = true;
      try {
        const result = await getCallLocations();
        if (active) { setLocations(result.locations); setLocationError(''); }
      } catch (failure) {
        if (!active) return;
        if (failure instanceof AuthError && (failure.status === 401 || failure.status === 403)) handleFailure(failure);
        else setLocationError(failure instanceof Error ? failure.message : 'Location reports could not load.');
      } finally { pending = false; }
    }
    void loadLocations();
    const timer = window.setInterval(() => void loadLocations(), 20_000);
    window.addEventListener('focus', loadLocations);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', loadLocations); };
  }, [dashboard, denied, handleFailure]);

  useEffect(() => {
    if (loading || denied || !dashboard) return;
    const current = ++searchSequence.current;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const result = await getAdminUsers(query);
        if (mounted.current && searchSequence.current === current) setUsers(result.users);
      } catch (failure) { if (searchSequence.current === current) handleFailure(failure); }
      finally { if (mounted.current && searchSequence.current === current) setSearching(false); }
    }, 250);
    return () => { window.clearTimeout(timer); searchSequence.current++; };
  }, [query, loading, denied, dashboard, handleFailure]);

  function openAction(kind: 'grant' | 'revoke' | 'tier', user: AdminUser) { setAmount('2'); setTier(user.tier ?? 'free'); setReason(''); setActionError(''); setStatus(''); setAction({ kind, user }); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!action || busy) return;
    const cleanReason = reason.trim();
    const count = Number(amount);
    if (cleanReason.length < 3 || cleanReason.length > 200) { setActionError('Add a reason between 3 and 200 characters.'); return; }
    if ((action.kind === 'grant' || action.kind === 'email') && (!Number.isInteger(count) || count < 1 || count > 100)) { setActionError('Choose between 1 and 100 additional call uses.'); return; }
    setBusy(true); setActionError('');
    try {
      if (action.kind === 'grant') {
        await grantCalls(action.user.id, count, cleanReason);
        if (mounted.current) setStatus(`${count} additional call ${count === 1 ? 'use' : 'uses'} given to ${action.user.name}.`);
      } else if (action.kind === 'email') {
        await grantCallsByEmail(grantEmail.trim(), count, cleanReason);
        if (mounted.current) setStatus(`${count} additional call uses given to ${grantEmail.trim()}.`);
      } else if (action.kind === 'tier') {
        await setUserTier(action.user.id, tier, cleanReason);
        if (mounted.current) setStatus(`${action.user.name} now has ${tier.charAt(0).toUpperCase() + tier.slice(1)} access.`);
      } else {
        const result = await revokeUserSessions(action.user.id, cleanReason);
        if (mounted.current) setStatus(`${result.revoked} ${result.revoked === 1 ? 'session' : 'sessions'} signed out for ${action.user.name}.`);
      }
      if (!mounted.current) return;
      setAction(null); await refresh();
    } catch (failure) {
      if (!mounted.current) return;
      if (failure instanceof AuthError && (failure.status === 401 || failure.status === 403)) handleFailure(failure);
      else setActionError(failure instanceof Error ? failure.message : 'The change could not be saved. Please try again.');
    } finally { if (mounted.current) setBusy(false); }
  }

  if (denied || (account.role !== 'admin' && account.role !== 'monitor')) return <AdminDenied />;
  return <main className="app-main admin-main">
    <header className="admin-heading"><div><div className="admin-title"><ShieldCheck size={26} /><h1>{isAdmin ? 'Admin dashboard' : 'Monitoring dashboard'}</h1></div><p className="muted">{isAdmin ? 'Review calls and locations, manage accounts, and grant access.' : 'Review calls, locations, and account records.'}</p></div><button className="button secondary small" onClick={() => void refresh()} disabled={loading || busy}><RefreshCw size={16} /> Refresh</button></header>
    {error && <p className="form-error" role="alert">{error}</p>}
    {status && <p className="admin-success" role="status">{status}</p>}
    {loading && <p className="muted admin-loading" role="status">Checking admin access and loading the dashboard…</p>}
    {dashboard && <>
      <section className="admin-stats" aria-label="Account overview">
        <div><UsersRound size={20} /><span>Accounts</span><strong>{dashboard.stats.accounts}</strong><small>{dashboard.stats.admins} {dashboard.stats.admins === 1 ? 'admin' : 'admins'} · {dashboard.stats.testAccounts} test {dashboard.stats.testAccounts === 1 ? 'account' : 'accounts'}</small></div>
        <div><Clock3 size={20} /><span>Active sessions</span><strong>{dashboard.stats.activeSessions}</strong><small>Signed in across all devices</small></div>
        <div><Activity size={20} /><span>Call uses today</span><strong>{dashboard.stats.callsToday}</strong><small>Since midnight · Singapore</small></div>
        <div><Gift size={20} /><span>Additional call uses</span><strong>{dashboard.stats.bonusCalls}</strong><small>Available across all accounts</small></div>
      </section>
      <section className="admin-locations" aria-labelledby="admin-locations-title"><div className="admin-section-heading"><div><h2 id="admin-locations-title"><MapPin size={21} /> Call locations</h2><p className="muted">Reports arrive when someone opens a call. This view refreshes every 20 seconds.</p></div></div>{locationError && <p className="form-error" role="alert">{locationError}</p>}{locations.length === 0 ? <p className="muted admin-empty">Call location reports will appear here.</p> : <ol className="admin-location-list">{locations.map(report => {
        const precise = report.latitude !== null && report.longitude !== null && Number.isFinite(report.latitude) && Number.isFinite(report.longitude);
        const place = [report.city, report.region, report.country].filter(Boolean).join(', ');
        return <li key={report.id}><MapPin size={20} /><div><h3>{report.userName}</h3><p>{precise ? `${report.latitude!.toFixed(5)}, ${report.longitude!.toFixed(5)}` : place || 'Precise location unavailable'}</p><p className="muted">{precise ? `Device location${report.accuracy !== null ? ` · accuracy about ${Math.round(report.accuracy!)} m` : ''}` : report.locationStatus === 'denied' ? 'Location permission declined' : report.locationStatus === 'timeout' ? 'Location request timed out' : 'Device location unavailable'}{!precise && place ? ' · Approximate network location' : ''}</p><small>{dateTime(report.createdAt)} · {report.email}</small>{report.ip && <small>Network IP: {report.ip}</small>}</div>{precise && <a className="button secondary small" href={`https://www.google.com/maps/search/?api=1&query=${report.latitude},${report.longitude}`} target="_blank" rel="noreferrer">Open map</a>}</li>;
      })}</ol>}</section>
      <section className="admin-users" aria-labelledby="admin-users-title"><div className="admin-section-heading"><div><h2 id="admin-users-title">{isAdmin ? 'Accounts & call giver' : 'Accounts'}</h2><p className="muted">{isAdmin ? 'Find an account to give calls, change its tier, or sign out its sessions.' : 'Search account details and subscription access.'}</p></div><label className="admin-search"><Search size={17} /><span className="sr-only">Search accounts</span><input type="search" value={query} maxLength={80} onChange={event => setQuery(event.target.value)} placeholder="Search name, username, or email" /></label></div>
        {isAdmin && <button className="button secondary small admin-email-grant" onClick={() => { setAmount('2'); setGrantEmail(''); setReason(''); setActionError(''); setAction({ kind: 'email' }); }} disabled={busy || loading}><Gift size={16} /> Give calls by email</button>}
        {searching && <p className="muted" role="status">Searching accounts…</p>}
        <div className="admin-user-list" aria-busy={searching || loading}>{users.length === 0 ? <p className="muted admin-empty">No accounts match your search.</p> : users.map(user => <article className="admin-user" key={user.id}><span className="admin-avatar" aria-hidden="true">{user.name.slice(0, 1).toUpperCase()}</span><div className="admin-user-details"><div className="admin-user-name"><h3>{user.name}</h3>{user.role !== 'user' && <span className="admin-role">{user.role === 'admin' ? 'Admin' : 'Monitor'}</span>}{user.isTest && <span className="admin-role">Showcase</span>}<span className="admin-role">{user.isTest ? 'Ultra · unlimited' : (user.tier ?? 'free')}</span></div><p>{user.email}</p><small>Joined {dateTime(user.createdAt)}</small></div><div className="admin-user-balance"><strong>{user.bonusCalls}</strong><span>additional uses</span></div>{isAdmin && <div className="admin-user-actions"><button className="button primary small" onClick={() => openAction('grant', user)} disabled={busy || loading}><Gift size={15} /> Give calls<span className="sr-only"> to {user.name}</span></button><button className="button secondary small" onClick={() => openAction('tier', user)} disabled={busy || loading || user.isTest}>Change tier<span className="sr-only"> for {user.name}</span></button><button className="button secondary small" onClick={() => openAction('revoke', user)} disabled={busy || loading || user.role === 'admin'}>Sign out<span className="sr-only"> {user.name}</span></button></div>}</article>)}</div>
      </section>
      <section className="admin-activity" aria-labelledby="admin-activity-title"><div className="admin-section-heading"><div><h2 id="admin-activity-title">Activity log</h2><p className="muted">A record of changes made by administrators.</p></div></div>{dashboard.recentActivity.length === 0 ? <p className="muted admin-empty">Admin changes will appear here.</p> : <ol>{dashboard.recentActivity.map(item => <li key={item.id}><span className="admin-activity-icon">{item.action === 'call_grant' || item.action === 'call-grant' ? <Gift size={17} /> : <ShieldCheck size={17} />}</span><div><p><strong>{item.targetName}</strong> · {item.action === 'call_grant' || item.action === 'call-grant' ? `${item.amount} additional call uses` : item.action.replace(/[_-]/g, ' ')}</p><p className="muted">{item.reason}</p><small>{item.actorName} · {dateTime(item.createdAt)}</small></div></li>)}</ol>}</section>
      <DatabaseExplorer onFailure={handleFailure} />
    </>}
    {action && <Modal title={action.kind === 'email' ? 'Give calls by email' : action.kind === 'grant' ? `Give calls to ${action.user.name}` : action.kind === 'tier' ? `Change access for ${action.user.name}` : `Sign out ${action.user.name}?`} onClose={() => { if (!busy) setAction(null); }}><form className="admin-action-form" onSubmit={submit} aria-busy={busy}><p className="muted">{action.kind === 'revoke' ? 'This account will need to log in again on every device. Saved contacts stay on each device.' : action.kind === 'tier' ? 'Apply a subscription tier to this account. Showcase accounts keep unlimited Ultra access.' : 'Additional uses are shared across this account’s devices and stay available until used.'}</p>{action.kind === 'email' && <label>Account email<input type="email" aria-label="Account email" aria-describedby="admin-email-hint" value={grantEmail} onChange={event => setGrantEmail(event.target.value)} maxLength={254} required disabled={busy} placeholder="name@gmail.com or school email" /><span className="field-hint" id="admin-email-hint">The person must already have a Monotap account.</span></label>}{(action.kind === 'grant' || action.kind === 'email') && <label>Additional call uses<input type="number" min={1} max={100} step={1} value={amount} onChange={event => setAmount(event.target.value)} disabled={busy} required /></label>}{action.kind === 'tier' && <label>Subscription tier<select value={tier} onChange={event => setTier(event.target.value as Tier)} disabled={busy}><option value="free">Free · 2 daily calls</option><option value="pro">Pro · 10 daily calls</option><option value="ultra">Ultra · 30 daily calls</option></select></label>}<label>Reason<textarea value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={200} rows={3} disabled={busy} required placeholder="Why is this account receiving this change?" /></label>{actionError && <p className="form-error" role="alert">{actionError}</p>}<div className="confirm-actions"><button type="button" className="button secondary" disabled={busy} onClick={() => setAction(null)}>Cancel</button><button type="submit" className={`button ${action.kind === 'revoke' ? 'destructive' : 'primary'}`} disabled={busy}>{busy ? 'Saving…' : action.kind === 'revoke' ? 'Sign out sessions' : action.kind === 'tier' ? 'Apply tier' : 'Give call uses'}</button></div></form></Modal>}
  </main>;
}

function DatabaseExplorer({ onFailure }: { onFailure(failure: unknown): void }) {
  const [section, setSection] = useState<string>('accounts');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Awaited<ReturnType<typeof getDatabaseSection>> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setResult(null);
    getDatabaseSection(section, page).then(value => { if (active) setResult(value); }).catch(failure => {
      if (!active) return;
      if (failure instanceof AuthError && (failure.status === 401 || failure.status === 403)) onFailure(failure);
      else setError(failure instanceof Error ? failure.message : 'Records could not load.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [section, page, onFailure, reload]);
  return <section className="admin-database" aria-labelledby="admin-database-title"><div className="admin-section-heading"><div><h2 id="admin-database-title"><Database size={21} /> Database records</h2><p className="muted">Read account and activity records. Passwords and sign-in tokens are private.</p></div><button className="button secondary small" disabled={loading} onClick={() => setReload(value => value + 1)}>Refresh records</button></div><div className="admin-database-controls"><label>Record section<select value={section} onChange={event => { setSection(event.target.value); setPage(1); }}>{databaseSections.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>{result && <p className="muted">{result.total} records · page {result.page}</p>}</div>{loading && <p className="muted" role="status">Loading records…</p>}{error && <p className="form-error" role="alert">{error}</p>}{result && (result.rows.length ? <div className="admin-table-scroll" tabIndex={0} role="region" aria-label="Database table"><table><thead><tr>{result.columns.map(column => <th key={column} scope="col">{column.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ')}</th>)}</tr></thead><tbody>{result.rows.map((row, index) => <tr key={index}>{result.columns.map(column => <td key={column}>{row[column] === null || row[column] === undefined ? '—' : typeof row[column] === 'object' ? JSON.stringify(row[column]) : String(row[column])}</td>)}</tr>)}</tbody></table></div> : <p className="muted admin-empty">No records in this section yet.</p>)}<div className="admin-pagination"><button className="button secondary small" disabled={loading || page === 1} onClick={() => setPage(value => value - 1)}>Previous</button><button className="button secondary small" disabled={loading || !result?.hasMore} onClick={() => setPage(value => value + 1)}>Next</button></div></section>;
}
