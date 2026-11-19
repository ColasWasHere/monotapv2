import { ShieldCheck, Smartphone, Trash2, ArrowUpRight, LockKeyhole, LogOut, UserRound, Palette as PaletteIcon, Gift } from 'lucide-react';
import type { AuthUser } from '../lib/auth';
import { usePalette } from '../hooks/useTheme';
import type { Palette } from '../hooks/useTheme';
import { useCallAccess } from './CallAccess';

const plans = [
  { tier: 'free', title: 'Free', calls: '2 call uses every 24 hours', detail: 'Trusted contacts, location reports, and red/black with day and night.' },
  { tier: 'pro', title: 'Pro', calls: '10 call uses every 24 hours', detail: 'Everything in Free, plus all three color themes.' },
  { tier: 'ultra', title: 'Ultra', calls: '30 call uses every 24 hours', detail: 'Everything in Pro, with a larger daily allowance.' }
] as const;
const colors: { id: Palette; title: string }[] = [{ id: 'red', title: 'Red & black' }, { id: 'sti', title: 'STI blue & yellow' }, { id: 'mono', title: 'Black & white' }];

export default function Settings({ native, account, loggingOut, logoutError, onLogout, onInstall, onReset }: { native: boolean; account: AuthUser; loggingOut: boolean; logoutError: string; onLogout(): void; onInstall(): void; onReset(): void }) {
  const { palette, setPalette } = usePalette();
  const { allowance } = useCallAccess();
  const showcase = allowance?.unlimited ?? account.isTest ?? false;
  const tier = showcase ? 'ultra' : allowance?.tier ?? account.tier ?? 'free';
  const customize = tier !== 'free';
  return <main className="app-main">
    <div className="app-page-heading"><div><h1>A little control.</h1></div></div>
    <section className="settings-section"><UserRound size={26} /><div><h2>Your account</h2><p><strong>{account.name}</strong><br /><span className="account-email">{account.email}</span></p>{(account.gradeYear || account.section) && <p>{[account.gradeYear, account.section].filter(Boolean).join(' · ')}</p>}<p>Logging out keeps saved contacts on this device. Anyone who signs in on this device can see them.</p>{logoutError && <p className="form-error" role="alert">{logoutError}</p>}<button className="button secondary small" disabled={loggingOut} onClick={onLogout}><LogOut size={17} />{loggingOut ? 'Logging out…' : 'Log out'}</button></div></section>
    <section className="settings-section"><Gift size={26} /><div><h2>Your access · {tier.charAt(0).toUpperCase() + tier.slice(1)}</h2>{account.isTest && <p className="showcase-access">Showcase account · unlimited call uses and every theme.</p>}<div className="subscription-plans">{plans.map(plan => <article key={plan.tier} aria-label={`${plan.title} tier`} className={tier === plan.tier ? 'selected-plan' : ''}><div><h3>{plan.title}</h3>{tier === plan.tier && <span>Current</span>}</div><strong>{plan.calls}</strong><p>{plan.detail}</p></article>)}</div><p>Additional call packs stay available until used. An administrator can grant calls by account email or change your tier. Payments are not enabled yet.</p></div></section>
    <section className="settings-section"><PaletteIcon size={26} /><div><h2>Theme</h2><p>Choose a palette for the website and app on this device. Day and night controls remain available at the top.</p><div className="palette-options" role="group" aria-label="Color theme">{colors.map(color => <button key={color.id} type="button" className="palette-option" aria-pressed={palette === color.id} disabled={!customize && color.id !== 'red'} onClick={() => setPalette(color.id)}><span className={`palette-swatch palette-${color.id}`} aria-hidden="true" />{color.title}</button>)}</div>{!customize && <p className="field-hint">Pro and Ultra include STI and monochrome themes.</p>}</div></section>
    <section className="settings-section"><ShieldCheck size={26} /><div><h2>Your privacy</h2><p>Monotap saves contact names and phone numbers on this device. It doesn't upload your contacts. Account details and signed-in sessions are stored on the server.</p><p>When you open the dialer, monitoring and administrators receive your account, call time, network IP, and approximate network area. Precise location is shared only when you allow location access. You can decline and still call.</p><p>Contacts aren't synced between devices or browsers. Clearing browser data or uninstalling can remove them. Use your device lock to protect your contacts and signed-in session.</p></div></section>
    <section className="settings-section"><Smartphone size={26} /><div><h2>{native ? 'On your phone' : 'Keep it close'}</h2><p>The app shell can load offline. Login, session checks and call access need internet. Placing a call needs a phone connection.</p>{!native && <button className="button secondary small" onClick={onInstall}>Install options <ArrowUpRight size={17} /></button>}</div></section>
    <section className="settings-section"><LockKeyhole size={26} /><div><h2>About calling</h2><p>Call uses refresh 24 hours after use. Opening the dialer uses one, even if you cancel the call. You confirm the call on your phone. A computer needs a compatible calling app. Your trusted contact is separate from official emergency services.</p></div></section>
    <section className="settings-section reset-section"><Trash2 size={25} /><div><h2>Reset this device</h2><p>Remove your saved contacts and start again with the default number, 0967 026 0645. Your account stays signed in.</p><button className="button secondary small danger" onClick={onReset}>Reset Monotap</button></div></section>
    <p className="field-hint">Monotap · v2.2.1</p>
  </main>;
}
