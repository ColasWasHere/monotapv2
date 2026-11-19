import { useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { X, RefreshCw } from 'lucide-react';
import { isNativeApp } from '../native/monotap';
import { useContacts } from './hooks/useContacts';
import { useAuth } from './hooks/useAuth';
import { MAX_CONTACTS } from './lib/contacts';
import type { Contact } from './lib/contacts';
import Landing from './components/Landing';
import AppShell from './components/AppShell';
import type { AppTab } from './components/AppShell';
import Onboarding from './components/Onboarding';
import Dashboard from './components/Dashboard';
import Contacts from './components/Contacts';
import Settings from './components/Settings';
import ContactEditor from './components/ContactEditor';
import InstallDialog from './components/InstallDialog';
import Modal from './components/Modal';
import Auth, { AuthLoading } from './components/Auth';
import { CallAccessProvider } from './components/CallAccess';
import Admin, { AdminDenied } from './components/Admin';

type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
const native = isNativeApp();

export default function App() {
  const data = useContacts();
  const auth = useAuth();
  const [hash, setHash] = useState(window.location.hash);
  const pendingAdmin = useRef(window.location.hash === '#/admin' || window.location.hash === '#/app/admin' || window.location.pathname.replace(/\/$/, '') === '/admin');
  const pendingApp = useRef<string | null>(null);
  const [editor, setEditor] = useState<{ contact?: Contact; primary: boolean } | null>(null);
  const [installOpen, setInstallOpen] = useState(false);
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [apkReady, setApkReady] = useState(false);
  const [confirmation, setConfirmation] = useState<Contact | 'reset' | null>(null);
  const [confirmationError, setConfirmationError] = useState('');
  const [status, setStatus] = useState('');
  const [update, setUpdate] = useState<((reload?: boolean) => Promise<void>) | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const mainRef = useRef<HTMLDivElement>(null);
  const previousScreen = useRef<string | null>(null);
  useEffect(() => {
    function navigate() { setHash(window.location.hash); setStatus(''); }
    function capture(e: Event) { e.preventDefault(); setInstallEvent(e as InstallEvent); }
    window.addEventListener('hashchange', navigate);
    window.addEventListener('beforeinstallprompt', capture);
    if (!native) {
      let reload: (reload?: boolean) => Promise<void>;
      reload = registerSW({ onNeedRefresh: () => setUpdate(() => reload) });
      fetch('/downloads.json').then(r => r.ok ? r.json() : null).then(info => setApkReady(info?.android === true)).catch(() => {});
    }
    return () => { window.removeEventListener('hashchange', navigate); window.removeEventListener('beforeinstallprompt', capture); };
  }, []);
  useEffect(() => { if (!status) return; const timer = window.setTimeout(() => setStatus(''), 6500); return () => window.clearTimeout(timer); }, [status]);
  const adminRoute = hash === '#/admin' || hash === '#/app/admin' || (!hash && window.location.pathname.replace(/\/$/, '') === '/admin');
  const inApp = native || hash.startsWith('#/') || adminRoute;
  const authRoute = hash === '#/login' || hash === '#/signup';
  const authMode = hash === '#/signup' ? 'signup' : 'login';
  const authenticated = Boolean(auth.session && !auth.loading && !auth.error);
  const monitoring = auth.session?.user.role === 'monitor';
  const staff = monitoring || auth.session?.user.role === 'admin';
  const tab: AppTab = adminRoute ? 'admin' : hash === '#/app/contacts' ? 'contacts' : hash === '#/app/settings' ? 'settings' : 'dashboard';
  const screen = !inApp ? 'landing' : auth.loading || auth.error ? 'session' : !authenticated ? authMode : adminRoute ? 'admin' : !data.state.onboarded ? 'onboarding' : tab;
  useEffect(() => {
    if (!inApp || auth.loading || auth.error) return;
    if (authenticated && authRoute) { window.location.hash = pendingAdmin.current || staff ? '/admin' : pendingApp.current ?? '/app'; pendingAdmin.current = false; }
    else if (!authenticated && !authRoute) {
      if (adminRoute) pendingAdmin.current = true;
      pendingApp.current = hash === '#/app/contacts' || hash === '#/app/settings' ? hash.slice(1) : null;
      window.location.hash = '/login';
    }
    else if (authenticated && !authRoute) pendingAdmin.current = false;
  }, [inApp, authenticated, auth.loading, auth.error, authRoute, adminRoute, staff, hash]);
  useEffect(() => {
    if (authenticated) return;
    setEditor(null); setConfirmation(null); setConfirmationError(''); setStatus('');
  }, [authenticated]);
  useEffect(() => {
    const titles: Record<string, string> = {
      landing: 'Monotap — Your person, one tap away',
      session: 'Opening Monotap · Monotap',
      login: 'Log in · Monotap',
      signup: 'Sign up · Monotap',
      onboarding: 'Set up your trusted contact · Monotap',
      dashboard: 'Dashboard · Monotap',
      contacts: 'Trusted contacts · Monotap',
      settings: 'Settings · Monotap',
      admin: monitoring ? 'Monitoring dashboard · Monotap' : 'Admin dashboard · Monotap'
    };
    document.title = titles[screen];
    if (screen !== 'landing' || previousScreen.current !== null) {
      if (screen !== 'landing' || !window.location.hash || window.location.hash === '#') window.scrollTo(0, 0);
      const heading = mainRef.current?.querySelector<HTMLElement>('h1');
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      } else {
        mainRef.current?.focus({ preventScroll: true });
      }
    }
    previousScreen.current = screen;
  }, [screen, monitoring]);
  useEffect(() => {
    if (inApp || hash.length < 2) return;
    const section = document.getElementById(hash.slice(1));
    section?.scrollIntoView();
  }, [hash, inApp]);
  function addContact() {
    if (data.state.contacts.length >= MAX_CONTACTS) { setStatus(`You can save up to ${MAX_CONTACTS} contacts. Edit or remove one first.`); return; }
    setEditor({ primary: false });
  }
  function editContact(contact: Contact) { setEditor({ contact, primary: contact.id === data.state.primaryId }); }
  function openConfirmation(value: Contact | 'reset') { setConfirmationError(''); setConfirmation(value); }
  function closeConfirmation() { setConfirmation(null); setConfirmationError(''); }
  function confirmChange() {
    if (!confirmation) return;
    const result = confirmation === 'reset' ? data.reset() : data.removeContact(confirmation.id);
    if (!result.ok) { setConfirmationError(result.error); return; }
    if (confirmation === 'reset') { pendingApp.current = null; setStatus(''); window.location.hash = '/app'; }
    else setStatus('Contact removed.');
    closeConfirmation();
  }
  async function install() {
    if (!installEvent) return;
    try { await installEvent.prompt(); await installEvent.userChoice; setInstallEvent(null); }
    catch { setStatus('Use your browser menu to install Monotap.'); }
  }
  async function signOut() {
    if (loggingOut) return;
    setLoggingOut(true); setLogoutError('');
    try {
      await auth.signOut();
      pendingApp.current = null;
      setEditor(null); closeConfirmation(); setStatus('');
      window.location.hash = '/login';
    } catch (failure) {
      setLogoutError(failure instanceof Error ? failure.message : 'Unable to log out. Please try again.');
    } finally { setLoggingOut(false); }
  }
  return <><a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); mainRef.current?.focus(); mainRef.current?.scrollIntoView(); }}>Skip to content</a><div id="main-content" ref={mainRef} tabIndex={-1}>
    {!inApp ? <Landing onInstall={() => setInstallOpen(true)} /> : auth.loading || auth.error ? <AuthLoading error={auth.error} onRetry={() => void auth.refresh()} /> : !authenticated ? <Auth mode={authMode} onAuthenticated={session => { auth.authenticated(session); setLogoutError(''); window.location.hash = pendingAdmin.current || session.user.role === 'admin' || session.user.role === 'monitor' ? '/admin' : pendingApp.current ?? '/app'; }} /> : adminRoute ? <AppShell tab="admin" native={native} admin={auth.session!.user.role === 'admin'} monitor={monitoring}>{staff ? <Admin key={auth.session!.user.id} account={auth.session!.user} onSessionExpired={auth.refresh} /> : <AdminDenied />}</AppShell> : !data.state.onboarded ? <Onboarding primary={data.primary} native={native} onChoose={() => editContact(data.primary)} onFinish={() => { const result = data.finishOnboarding(); if (result.ok) { window.location.hash = hash === '#/app/contacts' || hash === '#/app/settings' ? hash.slice(1) : pendingApp.current ?? '/app'; pendingApp.current = null; } else setStatus(result.error); }} /> : <CallAccessProvider account={auth.session!.user} key={auth.session!.user.id} onSessionExpired={() => void auth.refresh()}><AppShell tab={tab} native={native} admin={auth.session!.user.role === 'admin'} monitor={monitoring}>
      {data.warning && <div className="storage-warning" role="alert"><span>{data.warning}</span><button className="icon-button" aria-label="Dismiss storage warning" onClick={data.dismissWarning}><X size={18} /></button></div>}
      {tab === 'dashboard' ? <Dashboard primary={data.primary} contacts={data.state.contacts} persisted={data.persisted} onAdd={addContact} onEdit={editContact} onStatus={setStatus} /> : tab === 'contacts' ? <Contacts contacts={data.state.contacts} primaryId={data.state.primaryId} onAdd={addContact} onEdit={editContact} onRemove={openConfirmation} onPrimary={id => { const result = data.setPrimary(id); setStatus(result.ok ? 'Your one-tap contact has been updated.' : result.error); }} onStatus={setStatus} /> : <Settings native={native} account={auth.session!.user} loggingOut={loggingOut} logoutError={logoutError} onLogout={() => void signOut()} onInstall={() => setInstallOpen(true)} onReset={() => openConfirmation('reset')} />}
    </AppShell></CallAccessProvider>}
    {inApp && authenticated && !data.state.onboarded && data.warning && <div className="storage-warning onboarding-warning" role="alert">{data.warning}</div>}
  </div>
  {authenticated && editor && <ContactEditor {...editor} onClose={() => setEditor(null)} onSave={(contact, primary) => { const result = data.saveContact(contact, primary); setStatus(result.ok ? `${contact.name} saved on this device.` : ''); return result; }} />}
  {installOpen && <InstallDialog onClose={() => setInstallOpen(false)} install={installEvent ? install : undefined} apkReady={apkReady} />}
  {authenticated && confirmation && <Modal title={confirmation === 'reset' ? 'Start fresh on this device?' : `Remove ${confirmation.name}?`} onClose={closeConfirmation}><p className="muted modal-intro">{confirmation === 'reset' ? 'Your saved contacts will be removed. Monotap will return to the default trusted contact and setup screen.' : 'This contact will be removed from Monotap on this device. Your phone address book stays unchanged.'}</p>{confirmationError && <p className="form-error" role="alert">{confirmationError}</p>}<div className="confirm-actions"><button className="button secondary" onClick={closeConfirmation}>Cancel</button><button className="button destructive" onClick={confirmChange}>{confirmation === 'reset' ? 'Reset this device' : 'Remove contact'}</button></div></Modal>}
  {status && <div className="toast" role="status">{status}<button className="icon-button" aria-label="Dismiss message" onClick={() => setStatus('')}><X size={17} /></button></div>}
  {update && <div className="update-prompt" role="status"><span>A new version is ready.</span><button className="button secondary small" onClick={() => update(true)}><RefreshCw size={15} /> Update</button><button className="icon-button" aria-label="Dismiss update" onClick={() => setUpdate(null)}><X size={17} /></button></div>}
  </>;
}

