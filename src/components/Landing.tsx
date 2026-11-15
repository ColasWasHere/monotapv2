import { useEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, LockKeyhole, ShieldCheck, Plus } from 'lucide-react';
import Brand from './Brand';
import PhoneScene from './PhoneScene';
import CircleScene from './CircleScene';
import { ThemeToggle } from './ThemeToggle';
import '../landing.css';

export default function Landing({ onInstall }: { onInstall(): void }) {
  const root = useRef<HTMLDivElement>(null);
  const [previewPerson, setPreviewPerson] = useState<'Family' | 'Friend'>('Family');
  const conceptQuery = new URLSearchParams(window.location.search).get('concept');
  const comparing = conceptQuery === 'signal' || conceptQuery === 'b';
  useEffect(() => {
    const elements = root.current?.querySelectorAll<HTMLElement>('[data-reveal]');
    const art = root.current?.querySelector<HTMLElement>('.mt-local-art');
    if (!elements || !('IntersectionObserver' in window)) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const nativeTimeline = CSS.supports('animation-timeline: view()');
    let frame: number | null = null;
    let artVisible = false;
    const updateArt = () => {
      if (!art || !artVisible || reduced.matches || nativeTimeline || frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        const rect = art.getBoundingClientRect();
        const progress = Math.min(1, Math.max(0, (innerHeight - rect.top) / (innerHeight + rect.height)));
        art.style.setProperty('--local-scroll', progress.toFixed(3));
      });
    };
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        entry.target.classList.toggle('mt-visible', reduced.matches || entry.isIntersecting);
        if (entry.target === art) { artVisible = entry.isIntersecting; updateArt(); }
      });
    }, { threshold: 0.08 });
    elements.forEach(element => { element.classList.add('mt-reveal'); observer.observe(element); });
    const showAll = () => {
      if (reduced.matches) { elements.forEach(element => element.classList.add('mt-visible')); art?.style.setProperty('--local-scroll', '.5'); }
      else updateArt();
    };
    showAll();
    reduced.addEventListener('change', showAll);
    window.addEventListener('scroll', updateArt, { passive: true });
    window.addEventListener('resize', updateArt);
    return () => { observer.disconnect(); reduced.removeEventListener('change', showAll); window.removeEventListener('scroll', updateArt); window.removeEventListener('resize', updateArt); if (frame !== null) cancelAnimationFrame(frame); };
  }, []);

  return <div className="mt-landing" ref={root}>
    <header className="mt-header mt-width"><Brand /><nav aria-label="Website"><a href="#how-it-works">How it works</a><a href="#privacy">Your privacy</a><a href="#/login">Log in <ArrowUpRight size={14} /></a></nav><div className="mt-header-actions"><ThemeToggle className="mt-theme-toggle" /><button className="mt-header-install" onClick={onInstall}>Get the app <ArrowUpRight size={17} /></button></div></header>
    {comparing && <div className="mt-review-bar mt-width"><span>Concept B · Phone front comparison</span><a href={window.location.pathname}>Back to official <ArrowUpRight size={14} /></a></div>}
    <main>
      <section className="mt-hero mt-width"><div className="mt-hero-copy"><h1><span>A little tap.</span><span>A lot of</span><span className="mt-green">peace of mind.</span></h1><p>Save your trusted people.<br />Reach them in one tap, wherever<br className="mt-wide-break" /> the day takes you.</p><div className="mt-hero-actions"><a className="mt-primary" href="#/app">Open Monotap <span><ArrowUpRight size={22} /></span></a><a className="mt-quiet-link" href="#how-it-works">See how it works <ArrowDownRight size={19} /></a></div><div className="mt-hero-account"><LockKeyhole size={15} /> Your school account. Your people.</div></div>{comparing ? <PhoneScene variant="concept" /> : <CircleScene />}</section>
      <div className="mt-intro-line mt-width"><span>Made for your everyday.</span><span>Two call uses every 24 hours.<ArrowDownRight size={18} /></span></div>
      <section id="how-it-works" className="mt-process mt-width"><div className="mt-chapter-top" data-reveal><span className="mt-chapter-number">01 / GETTING STARTED</span><h2>Less to think about.<br /><span>More room to breathe.</span></h2><p>A familiar username. A person you trust.<br />You’re ready for whatever comes next.</p></div><div className="mt-process-rows" data-reveal>
        <article><span className="mt-step-index">01</span><div className="mt-step-content"><h3>Just your school username.</h3><p>Sign up or log in with your username and password. We add <span className="mt-school-domain">@ortigas-cainta.sti.edu.ph</span> for you.</p></div><div className="mt-step-example"><span>valencia.447728</span><ArrowUpRight size={21} /></div></article>
        <article><span className="mt-step-index">02</span><div className="mt-step-content"><h3>Choose your person.</h3><p>Add someone you trust, or choose a contact from your phone in the Android app. Their number stays on your device.</p></div><div className="mt-person-demo"><div className="mt-person-example"><button type="button" className="mt-person-tile" aria-label="Preview Family contact" aria-pressed={previewPerson === 'Family'} onClick={() => setPreviewPerson('Family')}><span>M</span><strong>Family</strong></button><button type="button" className="mt-person-tile" aria-label="Preview Friend contact" aria-pressed={previewPerson === 'Friend'} onClick={() => setPreviewPerson('Friend')}><span>R</span><strong>Friend</strong></button><a className="mt-person-add" href="#/app/contacts" aria-label="Add your person"><Plus size={20} /><span>Add yours</span></a></div><p className="mt-person-caption" role="status">Previewing {previewPerson}</p></div></article>
        <article><span className="mt-step-index">03</span><div className="mt-step-content"><h3>A little tap. You’re connected.</h3><p>Tap to open your phone’s dialer, then confirm the call. Your account gets two call-button uses every 24 hours.</p></div><a className="mt-step-link" href="#/app">Make it yours <ArrowUpRight size={21} /></a></article>
      </div></section>
      <section id="privacy" className="mt-privacy"><div className="mt-width mt-privacy-grid"><div className="mt-privacy-copy" data-reveal><span className="mt-chapter-number">02 / KEEPING IT PERSONAL</span><h2>Your people.<br /><span>Your device.</span></h2><p>Some things belong close to you.<br />Your contact list is one of them.</p><div className="mt-privacy-point"><ShieldCheck size={22} /><div><h3>Local, by design.</h3><p>Contact names and numbers stay on this device. We don’t send them to a server.</p></div></div><div className="mt-privacy-point"><LockKeyhole size={22} /><div><h3>You hold the controls.</h3><p>Change your trusted person, edit your circle, or clear your saved contacts whenever you need.</p></div></div></div><div className="mt-local-art mt-ledger-art" data-reveal aria-hidden="true"><div className="mt-local-stack mt-ledger"><div className="mt-ledger-header"><LockKeyhole size={26} /><span>Only on your device.</span></div><div className="mt-ledger-title">My circle<span>02</span></div><div className="mt-ledger-row"><span>M</span><div><strong>Family</strong><small>Trusted contact</small></div><span className="mt-ledger-dot" /></div><div className="mt-ledger-row"><span>R</span><div><strong>Friend</strong><small>Someone you trust</small></div><span className="mt-ledger-dot" /></div><div className="mt-ledger-footer"><span>Example contact list</span><span>No contact upload <ArrowUpRight size={16} /></span></div></div></div></div></section>
      <section className="mt-install mt-width" data-reveal><span className="mt-chapter-number">03 / TAKE A LITTLE CALM WITH YOU</span><div className="mt-install-main"><h2>Your person.<br /><span>One tap away.</span></h2><div><p>Keep Monotap close.<br />On the web, or in your pocket.</p><button className="mt-primary" onClick={onInstall}>Get Monotap <span><ArrowUpRight size={22} /></span></button><span className="mt-install-platforms">Web app <span /> Android <span /> iPhone web app</span></div></div></section>
    </main>
    <footer className="mt-footer mt-width"><div className="mt-footer-top"><Brand /><a className="mt-quiet-link" href="#/app">Open app <ArrowRight size={20} /></a></div><div className="mt-footer-bottom"><p>A little tap. A lot of peace of mind.<br /><a href="/downloads/monotap-original-logo.png" download>Download original logo <ArrowUpRight size={14} /></a></p><p>For immediate danger, call your local emergency services.<br />Monotap connects you to a trusted contact.</p><a href="#privacy">Your privacy <ArrowUpRight size={14} /></a></div></footer>
  </div>;
}
