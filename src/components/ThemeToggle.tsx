import { useTheme } from '../hooks/useTheme';
import '../theme.css';

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';
  return <button className={`theme-toggle ${className}`} type="button" onClick={toggleTheme}
    aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} aria-pressed={dark}
    title={dark ? 'Day mode' : 'Night mode'}>
    <span className="theme-toggle-sky" aria-hidden="true">
      <span className="theme-toggle-stars"><i /><i /><i /></span>
      <span className="theme-toggle-clouds"><i /><i /></span>
      <span className="theme-toggle-orb"><i /><i /><i /></span>
    </span>
  </button>;
}
export default ThemeToggle;
