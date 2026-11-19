import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let page: EventTarget & { documentElement: { dataset: Record<string, string>; style: { colorScheme: string } } };
let browser: EventTarget;
let media: EventTarget & { matches: boolean };
let saved: Map<string, string>;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { documentElement: { dataset: {}, style: { colorScheme: '' } } });
  media = Object.assign(new EventTarget(), { matches: false });
  browser = Object.assign(new EventTarget(), { matchMedia: () => media, setInterval });
  saved = new Map();
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', browser);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
    removeItem: (key: string) => saved.delete(key),
  });
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('local day and night', () => {
  it.each([[6, 59, 'dark'], [7, 0, 'light'], [18, 59, 'light'], [19, 0, 'dark']])('uses the local clock at %i:%i', async (hour, minute, theme) => {
    vi.setSystemTime(new Date(2026, 10, 17, Number(hour), Number(minute)));
    const { initializeTheme } = await import('./useTheme');
    initializeTheme();
    expect(page.documentElement.dataset.theme).toBe(theme);
    expect(page.documentElement.style.colorScheme).toBe(theme);
  });

  it('changes at sunset while open and keeps manual selections until reset', async () => {
    vi.setSystemTime(new Date(2026, 10, 17, 18, 59));
    const { initializeTheme, setTheme, followTime } = await import('./useTheme');
    initializeTheme();
    vi.advanceTimersByTime(60_000);
    expect(page.documentElement.dataset.theme).toBe('dark');
    setTheme('light');
    vi.advanceTimersByTime(60_000);
    expect(page.documentElement.dataset.theme).toBe('light');
    expect(saved.get('monotap.theme.rules.v1')).toBe('light');
    followTime();
    expect(page.documentElement.dataset.theme).toBe('dark');
    expect(saved.has('monotap.theme.rules.v1')).toBe(false);
  });

  it('keeps the chosen minimal theme when an older preference exists', async () => {
    vi.setSystemTime(new Date(2026, 10, 17, 12));
    saved.set('monotap.theme.v1', 'light');
    saved.set('monotap.theme.rules.v1', 'dark');
    const { initializeTheme, setTheme } = await import('./useTheme');
    initializeTheme();
    expect(page.documentElement.dataset.theme).toBe('dark');
    setTheme('light');
    expect(saved.has('monotap.theme.v1')).toBe(false);
    expect(saved.get('monotap.theme.rules.v1')).toBe('light');
  });

  it('resumes the clock when another rules tab clears its selection', async () => {
    vi.setSystemTime(new Date(2026, 10, 17, 12));
    saved.set('monotap.theme.rules.v1', 'dark');
    const { initializeTheme } = await import('./useTheme');
    initializeTheme();
    saved.delete('monotap.theme.rules.v1');
    browser.dispatchEvent(Object.assign(new Event('storage'), { key: 'monotap.theme.rules.v1' }));
    expect(page.documentElement.dataset.theme).toBe('light');
  });

  it('migrates the older theme choice and can return to local time', async () => {
    vi.setSystemTime(new Date(2026, 10, 17, 12));
    saved.set('monotap.theme.v1', 'dark');
    const { initializeTheme, followTime } = await import('./useTheme');
    initializeTheme();
    expect(page.documentElement.dataset.theme).toBe('dark');
    expect(saved.get('monotap.theme.rules.v1')).toBe('dark');
    expect(saved.has('monotap.theme.v1')).toBe(false);
    followTime();
    expect(page.documentElement.dataset.theme).toBe('light');
  });
});
