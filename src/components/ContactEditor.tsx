import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { BookUser, ArrowRight, LoaderCircle } from 'lucide-react';
import { normalizePhone } from '../lib/contacts';
import type { Contact, MutationResult } from '../lib/contacts';
import { canPickContacts, pickContact } from '../lib/device';
import Modal from './Modal';

type EditorError = { field: 'name' | 'number' | 'form'; message: string };

export default function ContactEditor({ contact, primary, onSave, onClose }: { contact?: Contact; primary: boolean; onSave(contact: Contact, primary: boolean): MutationResult; onClose(): void }) {
  const [name, setName] = useState(contact?.name ?? '');
  const [number, setNumber] = useState(contact?.number ?? '');
  const [relationship, setRelationship] = useState(contact?.relationship ?? '');
  const [makePrimary, setMakePrimary] = useState(primary);
  const [error, setError] = useState<EditorError | null>(null);
  const [picking, setPicking] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const numberInput = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const phoneHintId = useId();
  async function importContact() {
    setError(null); setPicking(true);
    try {
      const picked = await pickContact();
      if (picked) { setName(picked.name.slice(0, 60)); setNumber(picked.number.slice(0, 40)); }
    } catch (err) { setError({ field: 'form', message: err instanceof Error ? err.message : 'Enter your contact manually below.' }); }
    finally { setPicking(false); }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    const normalized = normalizePhone(number);
    if (!name.trim()) {
      setError({ field: 'name', message: 'Enter a name for your contact.' });
      nameInput.current?.focus();
      return;
    }
    if (!normalized) {
      setError({ field: 'number', message: 'Enter a valid phone number with 3–15 digits. Spaces and a leading + are okay.' });
      numberInput.current?.focus();
      return;
    }
    const result = onSave({ id: contact?.id ?? crypto.randomUUID(), name: name.trim(), number: normalized, relationship: relationship.trim() }, makePrimary);
    if (result.ok) onClose();
    else setError({ field: 'form', message: result.error });
  }
  return <Modal title={contact ? 'Edit your contact' : 'Choose your go-to person'} onClose={onClose}>
    <p className="muted modal-intro">A parent, a friend, or someone you can count on.</p>
    <button className="button secondary picker-button" type="button" onClick={importContact} disabled={picking}>{picking ? <LoaderCircle size={19} className="spin" /> : <BookUser size={19} />} {picking ? 'Opening contacts…' : 'Choose from phone'}</button>
    <p className="field-hint">{canPickContacts() ? 'Only the contact you choose is shared with Monotap.' : 'If your browser cannot open contacts, enter the details below.'}</p>
    <form onSubmit={submit} noValidate>
      <label className="field">Name<input ref={nameInput} data-autofocus autoComplete="off" maxLength={60} value={name} onChange={e => { setName(e.target.value); setError(current => current?.field === 'name' ? null : current); }} placeholder="e.g. Mom" required aria-invalid={error?.field === 'name' || undefined} aria-describedby={error?.field === 'name' ? errorId : undefined} /></label>
      <label className="field">Phone number<input ref={numberInput} type="tel" inputMode="tel" autoComplete="off" maxLength={40} value={number} onChange={e => { setNumber(e.target.value); setError(current => current?.field === 'number' ? null : current); }} placeholder="e.g. 0967 026 0645" required aria-invalid={error?.field === 'number' || undefined} aria-describedby={error?.field === 'number' ? `${phoneHintId} ${errorId}` : phoneHintId} /></label>
      <p className="field-hint" id={phoneHintId}>Use a country code, such as +63, when needed.</p>
      <label className="field">Relationship <span className="muted">(optional)</span><input autoComplete="off" maxLength={40} value={relationship} onChange={e => setRelationship(e.target.value)} placeholder="e.g. Family" /></label>
      <label className="check-label"><input type="checkbox" checked={makePrimary} disabled={primary} onChange={e => setMakePrimary(e.target.checked)} /><span>Make this my one-tap contact</span></label>
      {error && <p className="form-error" id={errorId} role="alert">{error.message}</p>}
      <button className="button primary full-width" type="submit">Save contact <ArrowRight size={18} /></button>
    </form>
    <p className="field-hint centered">Contact details stay on this device after you tap Save contact.</p>
  </Modal>;
}
