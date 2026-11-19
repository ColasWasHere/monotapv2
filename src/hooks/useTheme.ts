import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
export type Palette = 'red' | 'sti' | 'mono';
const key = 'monotap.theme.rules.v1';
const paletteKey = 'monotap.palette.v1';
const listeners = new Set<() => void>();
let current: Theme = 'light';
let preference: Theme | null = null;
let initialized = false;
let palette: Palette = 'red';

function savedPalette(): Palette {
  try {
    const value = localStorage.getItem(paletteKey);
    return value === 'sti' || value === 'mono' ? value : 'red';
  } catch { return 'red'; }
}
export function setPalette(value: Palette) {
  palette = value;
  try { localStorage.setItem(paletteKey, value); } catch {}
  document.documentElement.dataset.palette = value;
  listeners.forEach(listener => listener());
}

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
function localTheme(): Theme {
  const hour = new Date().getHours();
  return hour >= 7 && hour < 19 ? 'light' : 'dark';
}
export function initializeTheme() {
  if (initialized) return;
  initialized = true;
  palette = savedPalette();
  document.documentElement.dataset.palette = palette;
  const refresh = () => { if (preference === null) apply(localTheme()); };
  try {
    if (localStorage.getItem(key) === null) {
      const previous = localStorage.getItem('monotap.theme.v1');
      if (previous === 'dark' || previous === 'light') localStorage.setItem(key, previous);
    }
    localStorage.removeItem('monotap.theme.v1');
  } catch {}
  preference = savedTheme();
  apply(preference ?? localTheme());
  window.setInterval(refresh, 60_000);
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('storage', event => {
    if (event.key === paletteKey || event.key === null) {
      palette = savedPalette();
      document.documentElement.dataset.palette = palette;
      listeners.forEach(listener => listener());
    }
    if (event.key !== key && event.key !== null) return;
    preference = savedTheme();
    apply(preference ?? localTheme());
  });
}
export function setTheme(theme: Theme) {
  initializeTheme();
  preference = theme;
  try { localStorage.setItem(key, theme); } catch {}
  apply(theme);
}
export function followTime() {
  initializeTheme();
  preference = null;
  try { localStorage.removeItem(key); } catch {}
  apply(localTheme());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function snapshot() { initializeTheme(); return current; }
function automatic() { return preference === null; }
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, snapshot, () => 'light' as Theme);
  const followsTime = useSyncExternalStore(subscribe, automatic, () => true);
  return { theme, followsTime, followTime, toggleTheme: () => setTheme(theme === 'dark' ? 'light' : 'dark') };
}
export function usePalette() {
  const value = useSyncExternalStore(subscribe, () => palette, () => 'red' as Palette);
  return { palette: value, setPalette };
}
