import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, LockKeyhole, MapPin, ShieldCheck, Plus, Play, X } from 'lucide-react';
import Brand from './Brand';
import CircleScene from './CircleScene';
import PrivacyLedger from './PrivacyLedger';
import { ThemeToggle } from './ThemeToggle';
import '../landing.css';

function Walkthrough({ onClose }: { onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const current = dialog.current!;
    const playback = video.current;
    current.showModal();
    return () => { playback?.pause(); current.close(); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={dialog} className="mt-walkthrough-dialog" aria-labelledby="walkthrough-title" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => {
    if (event.target !== event.currentTarget) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
  }}><div className="mt-walkthrough-heading"><div><h2 id="walkthrough-title">A quick walkthrough.</h2><p>A text guide to setup, location sharing, and calling.</p></div><button className="icon-button" aria-label="Close walkthrough" onClick={onClose}><X size={22} /></button></div><video ref={video} controls playsInline preload="metadata" poster="/videos/walkthrough-poster.jpg" aria-label="Monotap tutorial"><source src="/videos/monotap-walkthrough.mp4" type="video/mp4" /><track kind="subtitles" src="/videos/monotap-walkthrough.vtt" srcLang="en" label="Guide text" />Your browser cannot play this video. <a href="/videos/monotap-walkthrough.mp4">Open the walkthrough</a>.</video><p className="mt-walkthrough-note">Demonstration data. You confirm calls in your phone’s dialer.</p></dialog>;
}

function LocationPreview({ received }: { received: boolean }) {
  const [precise, setPrecise] = useState(true);
  return <section id="monitoring" className="mt-monitoring"><div className="mt-width mt-monitor-grid">
    <div className="mt-monitor-copy" data-reveal><h2><span className="mt-title-line">A call.</span><br /><span>A place to look.</span></h2><p>When location is allowed, the monitoring team receives a device location. If it isn’t, available network details still arrive.</p><div className={`mt-location-map ${precise ? '' : 'mt-location-map-network'}`} aria-hidden="true"><div className="mt-location-road mt-location-road-a" /><div className="mt-location-road mt-location-road-b" /><div className="mt-location-pin"><MapPin size={24} strokeWidth={1.5} /></div><span className="mt-location-map-label">{precise ? 'Device location' : 'Approximate area'}</span></div><p className="mt-map-caption">Example only · Cainta, Rizal</p></div>
    <div className="mt-location-report" data-reveal><div className="mt-report-heading"><strong>Example location report</strong><div className="mt-location-methods" role="group" aria-label="Preview location method"><button aria-pressed={precise} onClick={() => setPrecise(true)}>Device location</button><button aria-pressed={!precise} onClick={() => setPrecise(false)}>Network fallback</button></div></div><h3 aria-live="polite">{received ? 'Sample report received.' : 'Ready to preview.'}</h3><dl><div><dt>Caller</dt><dd>Demo student</dd></div><div><dt>Permission</dt><dd>{precise ? 'Location allowed' : 'Location declined'}</dd></div><div><dt>{precise ? 'Location' : 'Network area'}</dt><dd>{precise ? '14.58000, 121.10000' : 'Cainta, Rizal · PH'}</dd></div><div><dt>{precise ? 'Precision' : 'Network IP'}</dt><dd>{precise ? 'Device location · about 20 m' : '203.0.113.23'}</dd></div><div><dt>Visible to</dt><dd>Monitoring + administrators</dd></div></dl><p>Sample data. Try the call preview above; no call or location request is made.</p></div>
  </div></section>;
}

const accessPlans = [
  { name: 'Free', calls: '02', detail: 'Trusted contacts and location reports.', theme: 'Red & black, with day and night.' },
  { name: 'Pro', calls: '10', detail: 'More daily uses. Every color theme.', theme: 'STI blue & yellow, red & black, or monochrome.' },
  { name: 'Ultra', calls: '30', detail: 'The largest daily allowance. Every color theme.', theme: 'The showcase account includes unlimited uses.' }
];
function AccessPreview() {
  const [selected, setSelected] = useState(0);
  const plan = accessPlans[selected];
  return <section id="access" className="mt-access"><div className="mt-width mt-access-grid"><div data-reveal><h2><span className="mt-title-line">Room for</span><br /><span>your people.</span></h2><p>Free for the everyday. More daily uses and more themes with Pro or Ultra.</p><a href="#/signup">Choose your access <ArrowUpRight size={19} /></a></div><div className="mt-tier-preview" data-reveal><div className="mt-tier-tabs" role="group" aria-label="Preview account tier">{accessPlans.map((item, index) => <button key={item.name} aria-pressed={selected === index} onClick={() => setSelected(index)}>{item.name}</button>)}</div><div className="mt-tier-count" aria-live="polite"><strong key={plan.name}>{plan.calls}</strong><span>call uses<br />every 24 hours</span></div><p className="mt-tier-description">{plan.detail}<br />{plan.theme}</p><small>Additional calls and tier changes are granted by an administrator. Payments aren’t enabled yet.</small></div></div></section>;
}

export default function Landing({ onInstall }: { onInstall(): void }) {
  const root = useRef<HTMLDivElement>(null);
  const [previewPerson, setPreviewPerson] = useState<'Family' | 'Friend'>('Family');
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const [sampleReceived, setSampleReceived] = useState(false);
  useEffect(() => {
    const elements = root.current?.querySelectorAll<HTMLElement>('[data-reveal]');
    const hero = root.current?.querySelector<HTMLElement>('.mt-hero');
    if (!elements || !('IntersectionObserver' in window)) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame: number | null = null;
    let heroVisible = true;
    const updateScroll = () => {
      if (reduced.matches || frame !== null || !heroVisible || !hero) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        if (reduced.matches) return;
        if (hero && heroVisible) {
          const rect = hero.getBoundingClientRect();
          hero.style.setProperty('--hero-scroll', Math.min(1, Math.max(0, -rect.top / rect.height)).toFixed(3));
        }
      });
    };
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        entry.target.classList.toggle('mt-visible', reduced.matches || entry.isIntersecting);
        if (entry.target === hero) { heroVisible = entry.isIntersecting; updateScroll(); }
      });
    }, { threshold: 0.08 });
    elements.forEach(element => { element.classList.add('mt-reveal'); observer.observe(element); });
    if (hero) observer.observe(hero);
    const showAll = () => {
      if (reduced.matches) { elements.forEach(element => element.classList.add('mt-visible')); hero?.style.setProperty('--hero-scroll', '0'); }
      else updateScroll();
    };
    showAll();
    reduced.addEventListener('change', showAll);
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll);
    return () => { observer.disconnect(); reduced.removeEventListener('change', showAll); window.removeEventListener('scroll', updateScroll); window.removeEventListener('resize', updateScroll); if (frame !== null) cancelAnimationFrame(frame); };
  }, []);

  return <div className="mt-landing" ref={root}>
    <header className="mt-header mt-width"><Brand /><nav aria-label="Website"><a href="#how-it-works">How it works</a><a href="#privacy">Your privacy</a><a href="#/login">Log in <ArrowUpRight size={14} /></a></nav><div className="mt-header-actions"><ThemeToggle className="mt-theme-toggle" /><button className="mt-header-install" onClick={onInstall}>Get the app <ArrowUpRight size={17} /></button></div></header>
    <main>
      <section className="mt-hero mt-width"><div className="mt-hero-copy"><h1 aria-label="A little tap. A lot of peace of mind."><span className="mt-tap-line" aria-hidden="true"><span className="mt-type-copy">A little tap.</span></span><span>A lot of</span><span className="mt-green">peace of mind.</span></h1><p>Your trusted people.<br />One tap away.</p><div className="mt-hero-actions"><a className="mt-primary" href="#/app">Open Monotap <span><ArrowUpRight size={22} /></span></a><button className="mt-quiet-link mt-tutorial-button" onClick={() => setWalkthroughOpen(true)}><Play size={17} /> Watch walkthrough</button></div><a className="mt-school-identity" href="https://www.sti.edu/" target="_blank" rel="noreferrer"><img src="/images/sti-logo.png" alt="STI College logo" width="72" height="47" /><span>STI College<strong>Ortigas-Cainta</strong></span></a></div><CircleScene onPreview={setSampleReceived} /></section>
      <section id="how-it-works" className="mt-process mt-width"><div className="mt-chapter-top" data-reveal><h2><span className="mt-title-line">Three steps.</span><br /><span>One familiar voice.</span></h2></div><div className="mt-process-rows" data-reveal>
        <article><span className="mt-step-index">01</span><div className="mt-step-content"><h3>Your account, verified.</h3><p>Use your school email or Gmail. Verify with a code sent to your inbox.</p></div><div className="mt-step-example"><span>valencia.447728</span><ArrowUpRight size={21} /></div></article>
        <article><span className="mt-step-index">02</span><div className="mt-step-content"><h3>Choose your person.</h3><p>Add a trusted contact, or choose one from your phone in the Android app.</p></div><div className="mt-person-demo"><div className="mt-person-example"><button type="button" className="mt-person-tile" aria-label="Preview Family contact" aria-pressed={previewPerson === 'Family'} onClick={() => setPreviewPerson('Family')}><span>M</span><strong>Family</strong></button><button type="button" className="mt-person-tile" aria-label="Preview Friend contact" aria-pressed={previewPerson === 'Friend'} onClick={() => setPreviewPerson('Friend')}><span>R</span><strong>Friend</strong></button><a className="mt-person-add" href="#/app/contacts" aria-label="Add your person"><Plus size={20} /><span>Add yours</span></a></div><p className="mt-person-caption" role="status">Previewing {previewPerson}</p></div></article>
        <article><span className="mt-step-index">03</span><div className="mt-step-content"><h3>Tap to call.</h3><p>Share your location with the monitoring team, then confirm in your phone’s dialer. Free includes two uses every 24 hours.</p></div><a className="mt-step-link" href="#/app">Open app <ArrowUpRight size={21} /></a></article>
      </div></section>
      <LocationPreview received={sampleReceived} />
      <section id="privacy" className="mt-privacy"><div className="mt-width mt-privacy-grid"><div className="mt-privacy-copy" data-reveal><h2><span className="mt-title-line">Your people.</span><br /><span>Your device.</span></h2><div className="mt-privacy-point"><ShieldCheck size={22} /><div><h3>Saved here.</h3><p>Contact names and numbers stay on your device. We don’t upload them.</p></div></div><div className="mt-privacy-point"><LockKeyhole size={22} /><div><h3>Your location, with permission.</h3><p>Your account and call report are available to monitoring. Precise location needs your permission.</p></div></div></div><PrivacyLedger /></div></section>
      <AccessPreview />
      <section className="mt-install mt-width" data-reveal><div className="mt-install-main"><h2><span className="mt-title-line">Keep it</span><br /><span>close.</span></h2><div><button className="mt-primary" onClick={onInstall}>Get Monotap <span><ArrowUpRight size={22} /></span></button><span className="mt-install-platforms">Web app <span /> Android <span /> iPhone web app</span></div></div></section>
    </main>
    {walkthroughOpen && <Walkthrough onClose={() => setWalkthroughOpen(false)} />}
    <footer className="mt-footer mt-width"><div className="mt-footer-top"><Brand /><a className="mt-quiet-link" href="#/app">Open app <ArrowRight size={20} /></a></div><div className="mt-footer-bottom"><p><a href="/downloads/monotap-original-logo.png" download>Download original logo <ArrowUpRight size={14} /></a></p><p>For immediate danger, call your local emergency services.<br />Monotap connects you to a trusted contact.</p><a href="#privacy">Your privacy <ArrowUpRight size={14} /></a></div></footer>
  </div>;
}
