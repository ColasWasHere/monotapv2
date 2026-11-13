import { ArrowUpRight, Plus, ShieldCheck, ArrowRight, UsersRound } from 'lucide-react';
import type { Contact } from '../lib/contacts';
import { formatPhone } from '../lib/contacts';
import CallLink from './CallLink';
import CallAccessStatus from './CallAccess';

export default function Dashboard({
  primary,
  contacts,
  persisted,
  onEdit,
  onAdd,
  onStatus,
}: {
  primary: Contact;
  contacts: Contact[];
  persisted: boolean;
  onEdit(contact: Contact): void;
  onAdd(): void;
  onStatus(message: string): void;
}) {
  return (
    <main className="app-main">
      <div className="app-page-heading">
        <div>
          <p className="eyebrow">YOUR LITTLE SAFETY NET</p>
          <h1>You're one tap away.</h1>
          <p>Keep your trusted person close.</p>
        </div>
        <span className="local-label">
          <span className="little-dot" />
          {persisted ? 'Saved on this device' : 'Ready to personalize'}
        </span>
      </div>
      <section className="call-panel" aria-label="One-tap contact">
        <div className="call-panel-copy">
          <span className="tiny-label">YOUR ONE-TAP CONTACT</span>
          <h2>{primary.name}</h2>
          <p className="primary-number">{formatPhone(primary.number)}</p>
          <span className="relationship">{primary.relationship || 'Someone you trust'}</span>
          <button className="change-contact" onClick={() => onEdit(primary)}>
            Edit contact <ArrowUpRight size={16} />
          </button>
        </div>
        <div className="call-panel-action">
          <CallLink contact={primary} large onStatus={onStatus} />
          <p>Opens your phone's dialer.<br />You confirm the call.</p>
        </div>
        <div className="call-panel-ring" aria-hidden="true" />
      </section>
      <CallAccessStatus />
      <div className="dashboard-note">
        <ShieldCheck size={20} />
        <p>Take a breath. Your people are within reach.</p>
      </div>
      <section className="dashboard-contacts">
        <div className="list-heading">
          <div>
            <h2>Your circle</h2>
            <p>A few familiar people, always close by.</p>
          </div>
          <a href="#/app/contacts" className="text-link">View all <ArrowRight size={18} /></a>
        </div>
        <div className="contact-list">
          {contacts.slice(0, 3).map(contact => (
            <div className="contact-row" key={contact.id}>
              <span className="contact-avatar">{contact.name.slice(0, 1).toUpperCase()}</span>
              <div className="contact-details">
                <strong>{contact.name}</strong>
                <span>{formatPhone(contact.number)}</span>
              </div>
              {contact.id === primary.id && <span className="primary-tag">One-tap</span>}
              <CallLink contact={contact} onStatus={onStatus} />
            </div>
          ))}
        </div>
        <button className="add-contact-row" onClick={onAdd}>
          <span><Plus size={20} /></span> Add a trusted contact
        </button>
      </section>
      <div className="dashboard-bottom">
        <UsersRound size={22} />
        <div>
          <strong>Made for your everyday.</strong>
          <p>Your school account, your trusted circle. Contact numbers stay on this device.</p>
        </div>
      </div>
      <p className="emergency-note">Monotap calls a trusted contact. For immediate danger, call your local emergency services.</p>
    </main>
  );
}
