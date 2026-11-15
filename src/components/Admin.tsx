import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Activity, ArrowLeft, Clock3, Gift, LockKeyhole, RefreshCw, Search, ShieldCheck, UsersRound } from 'lucide-react';
import { AuthError, getAdminDashboard, getAdminUsers, grantCalls, revokeUserSessions } from '../lib/auth';
import type { AdminDashboard, AdminUser, AuthUser } from '../lib/auth';
import Modal from './Modal';
import '../admin.css';

const dateTime = (value: number) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(value);

export function AdminDenied() {
  return <main className="app-main admin-denied"><LockKeyhole size={36} /><h1>Admin access only.</h1><p className="muted">This account does not have permission to open the admin page.</p><a className="button primary" href="#/app"><ArrowLeft size={17} /> Back to Monotap</a></main>;
}

export default function Admin({ account, onSessionExpired }: { account: AuthUser; onSessionExpired(): void }) {
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);
  const [status, setStatus] = useState('');
  const [action, setAction] = useState<{ kind: 'grant' | 'revoke'; user: AdminUser } | null>(null);
  const [amount, setAmount] = useState('2');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const sequence = useRef(0);
  const searchSequence = useRef(0);
  const mounted = useRef(true);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; sequence.current++; searchSequence.current++; }; }, []);

  const handleFailure = useCallback((failure: unknown) => {
    if (!mounted.current) return;
    if (failure instanceof AuthError && (failure.status === 401 || failure.status === 403)) {
      sequence.current++; searchSequence.current++;
      setDashboard(null); setUsers([]); setAction(null); setDenied(true); setError('');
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

  function openAction(kind: 'grant' | 'revoke', user: AdminUser) { setAmount('2'); setReason(''); setActionError(''); setStatus(''); setAction({ kind, user }); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!action || busy) return;
    const cleanReason = reason.trim();
    const count = Number(amount);
    if (cleanReason.length < 3 || cleanReason.length > 200) { setActionError('Add a reason between 3 and 200 characters.'); return; }
    if (action.kind === 'grant' && (!Number.isInteger(count) || count < 1 || count > 100)) { setActionError('Choose between 1 and 100 additional call uses.'); return; }
    setBusy(true); setActionError('');
    try {
      if (action.kind === 'grant') {
        await grantCalls(action.user.id, count, cleanReason);
        if (mounted.current) setStatus(`${count} additional call ${count === 1 ? 'use' : 'uses'} given to ${action.user.name}.`);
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

  if (denied || account.role !== 'admin') return <AdminDenied />;
  return <main className="app-main admin-main">
    <header className="admin-heading"><div><div className="admin-title"><ShieldCheck size={26} /><h1>Admin dashboard</h1></div><p className="muted">Manage accounts, give call access, and review recent activity.</p></div><button className="button secondary small" onClick={() => void refresh()} disabled={loading || busy}><RefreshCw size={16} /> Refresh</button></header>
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
      <section className="admin-users" aria-labelledby="admin-users-title"><div className="admin-section-heading"><div><h2 id="admin-users-title">Accounts & call giver</h2><p className="muted">Find an account, then give additional call uses or sign out its sessions.</p></div><label className="admin-search"><Search size={17} /><span className="sr-only">Search accounts</span><input type="search" value={query} maxLength={80} onChange={event => setQuery(event.target.value)} placeholder="Search name or username" /></label></div>
        {searching && <p className="muted" role="status">Searching accounts…</p>}
        <div className="admin-user-list" aria-busy={searching || loading}>{users.length === 0 ? <p className="muted admin-empty">No accounts match your search.</p> : users.map(user => <article className="admin-user" key={user.id}><span className="admin-avatar" aria-hidden="true">{user.name.slice(0, 1).toUpperCase()}</span><div className="admin-user-details"><div className="admin-user-name"><h3>{user.name}</h3>{user.role === 'admin' && <span className="admin-role">Admin</span>}{user.isTest && <span className="admin-role">Test</span>}</div><p>{user.username}</p><small>Joined {dateTime(user.createdAt)}</small></div><div className="admin-user-balance"><strong>{user.bonusCalls}</strong><span>additional uses</span></div><div className="admin-user-actions"><button className="button primary small" onClick={() => openAction('grant', user)} disabled={busy || loading}><Gift size={15} /> Give calls<span className="sr-only"> to {user.name}</span></button><button className="button secondary small" onClick={() => openAction('revoke', user)} disabled={busy || loading || user.role === 'admin'}>Sign out<span className="sr-only"> {user.name}</span></button></div></article>)}</div>
      </section>
      <section className="admin-activity" aria-labelledby="admin-activity-title"><div className="admin-section-heading"><div><h2 id="admin-activity-title">Activity log</h2><p className="muted">A record of changes made by administrators.</p></div></div>{dashboard.recentActivity.length === 0 ? <p className="muted admin-empty">Admin changes will appear here.</p> : <ol>{dashboard.recentActivity.map(item => <li key={item.id}><span className="admin-activity-icon">{item.action === 'call_grant' || item.action === 'call-grant' ? <Gift size={17} /> : <ShieldCheck size={17} />}</span><div><p><strong>{item.targetName}</strong> · {item.action === 'call_grant' || item.action === 'call-grant' ? `${item.amount} additional call uses` : item.action.replace(/[_-]/g, ' ')}</p><p className="muted">{item.reason}</p><small>{item.actorName} · {dateTime(item.createdAt)}</small></div></li>)}</ol>}</section>
    </>}
    {action && <Modal title={action.kind === 'grant' ? `Give calls to ${action.user.name}` : `Sign out ${action.user.name}?`} onClose={() => { if (!busy) setAction(null); }}><form className="admin-action-form" onSubmit={submit} aria-busy={busy}><p className="muted">{action.kind === 'grant' ? 'Additional uses are shared across this account’s devices. The two daily uses keep refreshing normally.' : 'This account will need to log in again on every device. Saved contacts stay on each device.'}</p>{action.kind === 'grant' && <label>Additional call uses<input type="number" min={1} max={100} step={1} value={amount} onChange={event => setAmount(event.target.value)} disabled={busy} required /></label>}<label>Reason<textarea value={reason} onChange={event => setReason(event.target.value)} minLength={3} maxLength={200} rows={3} disabled={busy} required placeholder={action.kind === 'grant' ? 'Why is this account receiving additional uses?' : 'Why are these sessions being signed out?'} /></label>{actionError && <p className="form-error" role="alert">{actionError}</p>}<div className="confirm-actions"><button type="button" className="button secondary" disabled={busy} onClick={() => setAction(null)}>Cancel</button><button type="submit" className={`button ${action.kind === 'grant' ? 'primary' : 'destructive'}`} disabled={busy}>{busy ? 'Saving…' : action.kind === 'grant' ? 'Give call uses' : 'Sign out sessions'}</button></div></form></Modal>}
  </main>;
}
