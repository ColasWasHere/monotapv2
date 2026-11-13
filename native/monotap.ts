import { Capacitor, registerPlugin } from '@capacitor/core'

export interface DeviceContact {
  name: string
  number: string
}

interface MonotapNativePlugin {
  pickContact(): Promise<DeviceContact & { cancelled?: boolean }>
  openDialer(options: { number: string }): Promise<void>
  setSession(options: { token: string }): Promise<void>
  getSession(): Promise<{ token: string | null }>
  clearSession(): Promise<void>
}

const native = registerPlugin<MonotapNativePlugin>('MonotapNative')

export const isNativeApp = () => Capacitor.isNativePlatform()

/** Opens the system picker. Only the selected phone number is returned. */
export async function pickDeviceContact(): Promise<DeviceContact | null> {
  if (!isNativeApp()) throw new Error('Device contact picker is only available in the mobile app.')
  const contact = await native.pickContact()
  return contact.cancelled ? null : { name: contact.name, number: contact.number }
}

/** Opens the dialer; the user must confirm placing the call. */
export async function openNativeDialer(number: string): Promise<void> {
  if (!isNativeApp()) throw new Error('Native dialer is only available in the mobile app.')
  await native.openDialer({ number })
}

/** Saves an opaque Bearer token in Android Keystore-backed storage or iOS Keychain. */
export async function setNativeSession(token: string): Promise<void> {
  if (!isNativeApp()) throw new Error('Secure session storage is only available in the mobile app.')
  await native.setSession({ token })
}

/** The API remains responsible for checking the saved session's expiry and revocation. */
export async function getNativeSession(): Promise<string | null> {
  if (!isNativeApp()) throw new Error('Secure session storage is only available in the mobile app.')
  return (await native.getSession()).token
}

/** Removes the local token; the caller separately requests server-side revocation. */
export async function clearNativeSession(): Promise<void> {
  if (!isNativeApp()) throw new Error('Secure session storage is only available in the mobile app.')
  await native.clearSession()
}
