export type Contact = { id: string; name: string; number: string; relationship: string };
export type SavedState = { version: 1; contacts: Contact[]; primaryId: string; onboarded: boolean };
export type MutationResult = { ok: true } | { ok: false; error: string };
export const STORAGE_KEY = 'monotap.v1';
export const MAX_CONTACTS = 20;

export const DEFAULT_CONTACT: Contact = {
  id: 'trusted-default', name: 'Trusted contact', number: '09670260645', relationship: 'Default contact'
};

export function normalizePhone(value: string): string | null {
  const trimmed = value.trim();
  if (!/^[+\d\s().-]+$/.test(trimmed) || trimmed.length > 40) return null;
  const number = trimmed.replace(/[\s().-]/g, '');
  return /^\+?\d{3,15}$/.test(number) ? number : null;
}

export function formatPhone(number: string): string {
  if (/^09\d{9}$/.test(number)) return `${number.slice(0, 4)} ${number.slice(4, 7)} ${number.slice(7)}`;
  return number;
}

export function telLink(number: string): string {
  const safe = normalizePhone(number);
  if (!safe) throw new Error('Invalid phone number');
  return `tel:${safe}`;
}

export function initialState(): SavedState {
  return { version: 1, contacts: [{ ...DEFAULT_CONTACT }], primaryId: DEFAULT_CONTACT.id, onboarded: false };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateState(value: unknown): SavedState | null {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.contacts) ||
      value.contacts.length === 0 || value.contacts.length > MAX_CONTACTS || typeof value.onboarded !== 'boolean') return null;
  const ids = new Set<string>();
  const contacts: Contact[] = [];
  for (const contact of value.contacts) {
    if (!isRecord(contact) || typeof contact.id !== 'string' || !/^[\w-]{1,80}$/.test(contact.id) || ids.has(contact.id) ||
        typeof contact.name !== 'string' || contact.name.trim().length < 1 || contact.name.length > 60 ||
        typeof contact.number !== 'string' || typeof contact.relationship !== 'string' || contact.relationship.length > 40) return null;
    const number = normalizePhone(contact.number);
    if (!number) return null;
    ids.add(contact.id);
    contacts.push({ id: contact.id, name: contact.name.trim(), number, relationship: contact.relationship.trim() });
  }
  if (typeof value.primaryId !== 'string' || !ids.has(value.primaryId)) return null;
  return { version: 1, contacts, primaryId: value.primaryId, onboarded: value.onboarded };
}

export function readState(): { state: SavedState; warning: string | null; persisted: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { state: initialState(), warning: null, persisted: false };
    const state = validateState(JSON.parse(raw));
    if (state) return { state, warning: null, persisted: true };
    return { state: initialState(), warning: 'Saved contacts could not be read. Please check your trusted contact before calling.', persisted: false };
  } catch {
    return { state: initialState(), warning: 'Device storage is unavailable or unreadable. Please check your contact before calling.', persisted: false };
  }
}

export function writeState(state: SavedState): boolean {
  const validated = validateState(state);
  if (!validated) return false;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(validated)); return true; }
  catch { return false; }
}
