import { Phone } from 'lucide-react';
import { telLink } from '../lib/contacts';
import type { Contact } from '../lib/contacts';
import { isNativeApp, openNativeDialer } from '../../native/monotap';
import { useCallAccess } from './CallAccess';

export default function CallLink({ contact, large = false, onStatus }: { contact: Contact; large?: boolean; onStatus(message: string): void }) {
  const access = useCallAccess();
  const retryable = access.canRetry(contact.number);
  const disabled = access.loading || access.pending || (!access.allowance?.available && !retryable);
  return <button type="button" className={large ? 'main-call' : 'contact-call'} disabled={disabled} aria-label={`Call ${contact.name}`} onClick={async () => {
    try {
      await access.consume(contact.number);
      if (isNativeApp()) await openNativeDialer(contact.number);
      else window.location.assign(telLink(contact.number));
      onStatus(`Dialer opened for ${contact.name}. Confirm the call on your phone.`);
    } catch (failure) {
      onStatus(failure instanceof Error ? failure.message : 'The dialer could not open. Use the number shown to call from your phone.');
    }
  }}><Phone size={large ? 34 : 20} strokeWidth={1.8} /><span>{access.pending && large ? 'Opening…' : retryable ? 'Retry call' : large ? 'Call contact' : 'Call'}</span></button>;
}
