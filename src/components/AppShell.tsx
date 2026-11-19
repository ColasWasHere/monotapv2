import { Home, UsersRound, Settings, ArrowUpRight, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import Brand from './Brand';
import { ThemeToggle } from './ThemeToggle';

export type AppTab = 'dashboard' | 'contacts' | 'settings' | 'admin';
const tabs = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'contacts', label: 'My contacts', icon: UsersRound },
  { id: 'settings', label: 'Settings', icon: Settings }
] as const;

export default function AppShell({ tab, native, admin = false, monitor = false, children }: { tab: AppTab; native: boolean; admin?: boolean; monitor?: boolean; children: ReactNode }) {
  const navigationTabs = admin || monitor ? [...tabs, { id: 'admin', label: admin ? 'Admin' : 'Monitoring', icon: ShieldCheck } as const] : tabs;
  const navigationLinks = navigationTabs.map(({ id, label, icon: Icon }) => (
    <a key={id} href={id === 'dashboard' ? '#/app' : id === 'admin' ? '#/admin' : `#/app/${id}`} className={tab === id ? 'active' : ''} aria-current={tab === id ? 'page' : undefined}>
      <Icon size={20} /><span>{label}</span>
    </a>
  ));

  return <div className="app-shell">
    <aside className="app-sidebar">
      <div className="app-brand-row"><Brand destination="#/app" /><ThemeToggle /></div>
      <nav aria-label="App">{navigationLinks}</nav>
      <div className="sidebar-bottom">
        <ShieldCheck size={25} /><p>Contacts stay on this device.</p>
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
    <nav className={`mobile-app-nav ${admin || monitor ? 'mobile-app-nav-admin' : ''}`} aria-label="Mobile app">{navigationLinks}</nav>
  </div>;
}
