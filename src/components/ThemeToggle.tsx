import { Clock3, Moon, Sun } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import '../theme.css';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, followsTime, followTime, toggleTheme } = useTheme();
  const dark = theme === 'dark';
  return <div className={`theme-cycle ${className}`}>
    <button className="theme-cycle-switch" type="button" onClick={toggleTheme}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} aria-pressed={dark}>
      {dark ? <Moon size={15} aria-hidden="true" /> : <Sun size={15} aria-hidden="true" />}<span>{dark ? 'Night' : 'Day'}</span>
    </button>
    <button className="theme-cycle-auto" type="button" onClick={followTime} aria-label="Follow local time"
      aria-pressed={followsTime} title="Day from 7am to 7pm; night after 7pm"><Clock3 size={15} aria-hidden="true" /></button>
  </div>;
}
export default ThemeToggle;
