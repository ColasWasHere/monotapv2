import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialState, MAX_CONTACTS, normalizePhone, readState, STORAGE_KEY, telLink, validateState, writeState } from './contacts';

afterEach(() => vi.unstubAllGlobals());

describe('phone safety', () => {
  it('normalizes local and international numbers', () => {
    expect(normalizePhone('0967 026 0645')).toBe('09670260645');
    expect(normalizePhone('+63 (967) 026-0645')).toBe('+639670260645');
    expect(normalizePhone('911')).toBe('911');
  });
  it('rejects URI injection, USSD, multiple numbers, and invalid input', () => {
    for (const value of ['javascript:alert(1)', '09670260645?body=x', '*123#', '123;456', '123,456', '++123', '+12', '1'.repeat(16), '<script>', '']) {
      expect(normalizePhone(value)).toBeNull();
      expect(() => telLink(value)).toThrow();
    }
    expect(telLink('0967 026 0645')).toBe('tel:09670260645');
  });
});

describe('local contact schema', () => {
  it('restores valid data without removing local phone prefixes', () => {
    expect(validateState(JSON.parse(JSON.stringify(initialState())))).toEqual(initialState());
  });
  it('rejects corrupt data, duplicate IDs, invalid primary contacts, and excessive lists', () => {
    const state = initialState();
    for (const value of [null, [], { ...state, version: 2 }, { ...state, primaryId: 'missing' }, { ...state, contacts: [] },
      { ...state, contacts: [...state.contacts, ...state.contacts] },
      { ...state, contacts: [{ ...state.contacts[0], number: 'tel:123' }] },
      { ...state, contacts: [{ ...state.contacts[0], name: '' }] }]) expect(validateState(value)).toBeNull();
  });
  it('accepts twenty distinct contacts and rejects a twenty-first', () => {
    const state = initialState();
    const contacts = Array.from({ length: MAX_CONTACTS + 1 }, (_, i) => ({ ...state.contacts[0], id: `contact-${i}`, name: `Contact ${i}` }));
    expect(validateState({ ...state, contacts: contacts.slice(0, MAX_CONTACTS), primaryId: contacts[0].id })?.contacts).toHaveLength(20);
    expect(validateState({ ...state, contacts, primaryId: contacts[0].id })).toBeNull();
  });
  it('normalizes contact fields without changing the caller data', () => {
    const state = initialState();
    state.contacts[0] = { ...state.contacts[0], name: ' Mom ', number: '+63 (917) 555-0123', relationship: ' Family ' };
    expect(validateState(state)?.contacts[0]).toEqual({ ...state.contacts[0], name: 'Mom', number: '+639175550123', relationship: 'Family' });
    expect(state.contacts[0].name).toBe(' Mom ');
  });
});

describe('device persistence', () => {
  it('leaves fresh devices unsaved and never writes during a read', () => {
    const storage = { getItem: vi.fn(() => null), setItem: vi.fn() };
    vi.stubGlobal('localStorage', storage);
    expect(readState()).toEqual({ state: initialState(), warning: null, persisted: false });
    expect(storage.getItem).toHaveBeenCalledWith(STORAGE_KEY);
    expect(storage.setItem).not.toHaveBeenCalled();
  });
  it('reports validated existing contacts as persisted', () => {
    const state = { ...initialState(), onboarded: true };
    vi.stubGlobal('localStorage', { getItem: vi.fn(() => JSON.stringify(state)) });
    expect(readState()).toEqual({ state, warning: null, persisted: true });
  });
  it('recovers corrupt JSON and invalid schemas without replacing their stored data', () => {
    for (const raw of ['{broken-json', JSON.stringify({ ...initialState(), primaryId: 'missing' })]) {
      const storage = { getItem: vi.fn(() => raw), setItem: vi.fn() };
      vi.stubGlobal('localStorage', storage);
      const result = readState();
      expect(result.state).toEqual(initialState());
      expect(result.persisted).toBe(false);
      expect(result.warning).toMatch(/storage|saved|read/i);
      expect(storage.setItem).not.toHaveBeenCalled();
    }
  });
  it('handles denied reads without claiming the default was saved', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new DOMException('Denied', 'SecurityError'); } });
    const result = readState();
    expect(result.state).toEqual(initialState());
    expect(result.persisted).toBe(false);
    expect(result.warning).toMatch(/unavailable/i);
  });
  it('validates and normalizes the complete state before persisting', () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem });
    const state = initialState();
    state.contacts[0] = { ...state.contacts[0], name: ' Mom ', number: '+63 (917) 555-0123' };
    expect(writeState(state)).toBe(true);
    expect(setItem).toHaveBeenCalledOnce();
    expect(setItem).toHaveBeenCalledWith(STORAGE_KEY, JSON.stringify(validateState(state)));
    expect(state.contacts[0].name).toBe(' Mom ');
  });
  it('rejects invalid proposed changes without touching storage', () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem });
    for (const state of [
      { ...initialState(), primaryId: 'missing' },
      { ...initialState(), contacts: [] },
      { ...initialState(), contacts: [{ ...initialState().contacts[0], number: '*123#' }] }
    ]) expect(writeState(state)).toBe(false);
    expect(setItem).not.toHaveBeenCalled();
  });
  it('returns failure and preserves the stored contact after quota errors', () => {
    const before = JSON.stringify({ ...initialState(), onboarded: true });
    const storage = {
      getItem: vi.fn(() => before),
      setItem: vi.fn(() => { throw new DOMException('Full', 'QuotaExceededError'); })
    };
    vi.stubGlobal('localStorage', storage);
    expect(writeState(initialState())).toBe(false);
    expect(readState()).toEqual({ state: JSON.parse(before), warning: null, persisted: true });
  });
  it('returns failure when saving is denied', () => {
    vi.stubGlobal('localStorage', { setItem: () => { throw new DOMException('Denied', 'SecurityError'); } });
    expect(writeState(initialState())).toBe(false);
  });
});
