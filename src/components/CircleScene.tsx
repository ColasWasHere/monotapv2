import { useState } from 'react';
import { ArrowUpRight, Check, LockKeyhole, Phone, Plus } from 'lucide-react';
import '../circle.css';

const people = [
  { name: 'Family', initial: 'M' },
  { name: 'Friend', initial: 'R' },
  { name: 'Your person', initial: 'Y' },
];

export default function CircleScene({ onPreview }: { onPreview?(connected: boolean, person: string): void }) {
  const [selected, setSelected] = useState(0);
  const [connected, setConnected] = useState(false);
  const person = people[selected];
  function choose(index: number) { setSelected(index); setConnected(false); onPreview?.(false, people[index].name); }
  function tryCall() { setConnected(!connected); onPreview?.(!connected, person.name); }

  return <div className={`mt-circle-scene ${connected ? 'mt-circle-connected' : ''}`} aria-label="Interactive contact circle">
    <div className="mt-circle-top"><span>Your circle.</span><span>Try the preview <ArrowUpRight size={15} /></span></div>
    <div className="mt-circle-canvas">
      <div className="mt-circle-center">
        <span className="mt-circle-person-name" key={person.name}>{person.name}</span>
        <button className="mt-circle-call" aria-label="Try the call button preview" aria-pressed={connected} onClick={tryCall}>
          {connected ? <Check size={42} strokeWidth={1.4} /> : <Phone size={42} strokeWidth={1.4} />}
          <span>{connected ? 'You’ve got this' : `Call ${person.name === 'Your person' ? 'your person' : person.name}`}</span>
        </button>
        <p className="mt-circle-caption" aria-live="polite">{connected ? 'Preview complete. No call placed.' : 'Preview only. No call will be placed.'}</p>
      </div>
      {people.map((item, index) => <button key={item.name} className={`mt-circle-person mt-circle-person-${index}`} aria-label={`Choose ${item.name} in preview`} aria-pressed={index === selected} onClick={() => choose(index)}><span>{item.initial}</span><strong>{item.name}</strong></button>)}
      <a className="mt-circle-add" href="#/app/contacts" aria-label="Add someone to your circle"><Plus size={19} /></a>
    </div>
    <div className="mt-circle-bottom"><div><span className="mt-circle-status-dot" /><strong>Call + location.</strong><span>{connected ? 'Example report ready.' : 'One action.'}</span></div><p><LockKeyhole size={13} /> Contact details stay on your device.</p>{connected && <a className="mt-circle-report-link" href="#monitoring">See the sample report <ArrowUpRight size={15} /></a>}</div>
  </div>;
}
