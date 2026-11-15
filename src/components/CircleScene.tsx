import { useState } from 'react';
import { ArrowUpRight, Check, LockKeyhole, Phone, Plus } from 'lucide-react';
import '../circle.css';

const people = [
  { name: 'Family', initial: 'M', caption: 'A familiar voice.' },
  { name: 'Friend', initial: 'R', caption: 'Someone who gets you.' },
  { name: 'Your person', initial: 'Y', caption: 'Always worth a little tap.' },
];
const connections = ['M158 55 C195 60 190 125 218 167', 'M470 194 C435 185 360 200 327 224', 'M110 429 C170 429 188 374 218 323'];

export default function CircleScene() {
  const [selected, setSelected] = useState(0);
  const [connected, setConnected] = useState(false);
  const person = people[selected];
  function choose(index: number) { setSelected(index); setConnected(false); }

  return <div className={`mt-circle-scene ${connected ? 'mt-circle-connected' : ''}`} aria-label="Interactive contact circle">
    <div className="mt-circle-top"><span>Your circle.</span><span>Choose your person <ArrowUpRight size={15} /></span></div>
    <div className="mt-circle-canvas">
      <div className="mt-circle-orbit mt-circle-orbit-outer" aria-hidden="true" />
      <svg className="mt-circle-connection" viewBox="0 0 500 490" preserveAspectRatio="none" fill="none" aria-hidden="true"><path key={selected} d={connections[selected]} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
      <div className="mt-circle-center">
        <span className="mt-circle-person-name">{person.name}</span>
        <button className="mt-circle-call" aria-label="Try the call button preview" aria-pressed={connected} onClick={() => setConnected(value => !value)}>
          {connected ? <Check size={42} strokeWidth={1.4} /> : <Phone size={42} strokeWidth={1.4} />}
          <span>{connected ? 'You’ve got this' : `Call ${person.name === 'Your person' ? 'your person' : person.name}`}</span>
        </button>
        <p className="mt-circle-caption" aria-live="polite">{connected ? 'A little reassurance.' : person.caption}</p>
      </div>
      {people.map((item, index) => <button key={item.name} className={`mt-circle-person mt-circle-person-${index}`} aria-label={`Choose ${item.name} in preview`} aria-pressed={index === selected} onClick={() => choose(index)}><span>{item.initial}</span><strong>{item.name}</strong></button>)}
      <a className="mt-circle-add" href="#/app/contacts" aria-label="Add someone to your circle"><Plus size={19} /></a>
    </div>
    <div className="mt-circle-bottom"><div><span className="mt-circle-status-dot" /><strong>Two daily call uses.</strong><span>Across your devices.</span></div><p><LockKeyhole size={13} /> Preview only. Contact details stay on your device.</p></div>
  </div>;
}
