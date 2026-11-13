import { isNativeApp, pickDeviceContact } from '../../native/monotap';

type BrowserContact = { name?: string[]; tel?: string[] };
type ContactNavigator = Navigator & { contacts?: { select(properties: string[], options: { multiple: boolean }): Promise<BrowserContact[]> } };

export function canPickContacts(): boolean {
  return isNativeApp() || ('contacts' in navigator && window.isSecureContext);
}

export async function pickContact(): Promise<{ name: string; number: string } | null> {
  if (isNativeApp()) return pickDeviceContact();
  const contacts = (navigator as ContactNavigator).contacts;
  if (!contacts) throw new Error('Contact selection is not supported here. Enter the number below.');
  try {
    const result = await contacts.select(['name', 'tel'], { multiple: false });
    if (!result.length) return null;
    return { name: result[0].name?.[0] ?? '', number: result[0].tel?.[0] ?? '' };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw new Error('Could not open contacts. You can enter the number below.');
  }
}
