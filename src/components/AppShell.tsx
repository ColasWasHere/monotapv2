import { Home, UsersRound, Settings, ArrowUpRight, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import Brand from './Brand';
import { ThemeToggle } from './ThemeToggle';

export type AppTab = 'dashboard' | 'contacts' | 'settings';
const tabs = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'contacts', label: 'My contacts', icon: UsersRound },
  { id: 'settings', label: 'Settings', icon: Settings }
] as const;

export default function AppShell({ tab, native, children }: { tab: AppTab; native: boolean; children: ReactNode }) {
  const navigationLinks = tabs.map(({ id, label, icon: Icon }) => (
    <a key={id} href={id === 'dashboard' ? '#/app' : `#/app/${id}`} className={tab === id ? 'active' : ''} aria-current={tab === id ? 'page' : undefined}>
      <Icon size={20} /><span>{label}</span>
    </a>
  ));

  return <div className="app-shell">
    <aside className="app-sidebar">
      <div className="app-brand-row"><Brand destination="#/app" /><ThemeToggle /></div>
      <p className="sidebar-caption">A little peace of mind.</p>
      <nav aria-label="App">{navigationLinks}</nav>
      <div className="sidebar-bottom">
        <ShieldCheck size={25} /><p>Your people.<br />Your device.</p><small>Your school. Your circle.</small>
        {!native && <a href="#" className="text-link">About Monotap <ArrowUpRight size={16} /></a>}
      </div>
    </aside>
    <div className="app-content">
      <header className="mobile-app-header">
        <Brand destination="#/app" />
        <div className="theme-header-actions"><span className="local-label"><span className="little-dot" /> On this device</span><ThemeToggle /></div>
      </header>
      {children}
    </div>
    <nav className="mobile-app-nav" aria-label="Mobile app">{navigationLinks}</nav>
  </div>;
}
