import { useRef, useState } from 'react';
import { initialState, readState, validateState, writeState } from '../lib/contacts';
import type { Contact, MutationResult, SavedState } from '../lib/contacts';

export function useContacts() {
  const [loaded] = useState(readState);
  const [state, setState] = useState<SavedState>(loaded.state);
  const stateRef = useRef(state);
  const [warning, setWarning] = useState(loaded.warning);
  const [persisted, setPersisted] = useState(loaded.persisted);

  function commit(proposed: SavedState): MutationResult {
    const validated = validateState(proposed);
    if (!validated) return { ok: false, error: 'This contact change is invalid. Please check the details and try again.' };
    if (!writeState(validated)) {
      const error = 'Device storage could not save this change. Please free up space or enable storage, then try again.';
      setWarning(error);
      return { ok: false, error };
    }
    stateRef.current = validated;
    setState(validated);
    setPersisted(true);
    setWarning(null);
    return { ok: true };
  }

  const primary = state.contacts.find(c => c.id === state.primaryId) ?? state.contacts[0];
  return {
    state, primary, warning, persisted,
    dismissWarning: () => setWarning(null),
    finishOnboarding: (): MutationResult => commit({ ...stateRef.current, onboarded: true }),
    saveContact: (contact: Contact, makePrimary: boolean): MutationResult => {
      const current = stateRef.current;
      return commit({
        ...current,
        contacts: current.contacts.some(c => c.id === contact.id)
          ? current.contacts.map(c => c.id === contact.id ? contact : c)
          : [...current.contacts, contact],
        primaryId: makePrimary ? contact.id : current.primaryId
      });
    },
    setPrimary: (id: string): MutationResult => {
      const current = stateRef.current;
      if (!current.contacts.some(c => c.id === id)) return { ok: false, error: 'Choose a saved contact before making it your one-tap contact.' };
      return commit({ ...current, primaryId: id });
    },
    removeContact: (id: string): MutationResult => {
      const current = stateRef.current;
      if (!current.contacts.some(c => c.id === id)) return { ok: false, error: 'This contact is no longer saved on this device.' };
      if (current.contacts.length === 1) return { ok: false, error: 'Keep at least one trusted contact saved.' };
      const contacts = current.contacts.filter(c => c.id !== id);
      return commit({ ...current, contacts, primaryId: current.primaryId === id ? contacts[0].id : current.primaryId });
    },
    reset: (): MutationResult => commit(initialState())
  };
}
