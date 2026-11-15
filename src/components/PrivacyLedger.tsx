import { ArrowUpRight, LockKeyhole } from 'lucide-react';
import '../ledger.css';

export default function PrivacyLedger() {
  return <div className="mt-ledger-art" data-reveal aria-hidden="true">
    <div className="mt-ledger">
      <div className="mt-ledger-header"><LockKeyhole size={26} /><span>Only on your device.</span></div>
      <div className="mt-ledger-title">My circle<span>02</span></div>
      <div className="mt-ledger-row"><span>M</span><div><strong>Family</strong><small>Trusted contact</small></div><span className="mt-ledger-dot" /></div>
      <div className="mt-ledger-row"><span>R</span><div><strong>Friend</strong><small>Someone you trust</small></div><span className="mt-ledger-dot" /></div>
      <div className="mt-ledger-footer"><span>Example contact list</span><span>No contact upload <ArrowUpRight size={16} /></span></div>
    </div>
  </div>;
}
