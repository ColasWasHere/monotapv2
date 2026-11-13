import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
const key = 'monotap.theme.v1';
const listeners = new Set<() => void>();
let current: Theme = 'light';
let preference: Theme | null = null;
let initialized = false;

function savedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(key);
    return value === 'dark' || value === 'light' ? value : null;
  } catch { return null; }
}
function apply(theme: Theme) {
  current = theme;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  listeners.forEach(listener => listener());
}
export function initializeTheme() {
  if (initialized) return;
  initialized = true;
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  preference = savedTheme();
  apply(preference ?? (media.matches ? 'dark' : 'light'));
  media.addEventListener('change', event => {
    if (preference === null) apply(event.matches ? 'dark' : 'light');
  });
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    preference = savedTheme();
    apply(preference ?? (media.matches ? 'dark' : 'light'));
  });
}
export function setTheme(theme: Theme) {
  initializeTheme();
  preference = theme;
  try { localStorage.setItem(key, theme); } catch { /* The switch still works for this visit. */ }
  apply(theme);
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function snapshot() { initializeTheme(); return current; }
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, snapshot, () => 'light' as Theme);
  return { theme, toggleTheme: () => setTheme(theme === 'dark' ? 'light' : 'dark') };
}
