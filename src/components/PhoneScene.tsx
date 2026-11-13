import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { ArrowUpRight, Phone, RotateCcw, Signal, BatteryFull, LockKeyhole } from 'lucide-react';

const INITIAL_ANGLE = -24;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export default function PhoneScene({ variant = 'official' }: { variant?: 'official' | 'concept' }) {
  const stage = useRef<HTMLDivElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const angle = useRef(INITIAL_ANGLE);
  const pointer = useRef({ x: 0, y: 0 });
  const dragging = useRef<{ id: number; x: number; angle: number } | null>(null);
  const frame = useRef<number | null>(null);
  const reducedMotion = useRef(false);
  const scroll = useRef(0);
  const visible = useRef(true);
  const [demo, setDemo] = useState(false);
  const controlId = useId();
  const hintId = useId();
  const renderView = useCallback(() => {
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (!phone.current) return;
      if (stage.current && visible.current && !reducedMotion.current) {
        const rect = stage.current.getBoundingClientRect();
        scroll.current = clamp(-rect.top / rect.height, 0, 1);
      }
      phone.current.style.setProperty('--phone-x', `${-9 + pointer.current.y + scroll.current * 17}deg`);
      phone.current.style.setProperty('--phone-y', `${angle.current + pointer.current.x + scroll.current * 38}deg`);
      stage.current?.style.setProperty('--phone-scroll', scroll.current.toFixed(3));
      phone.current.style.setProperty('--phone-glint', `${50 + (angle.current + pointer.current.x) * 0.6}%`);
      if (slider.current) slider.current.value = String(Math.round(angle.current));
    });
  }, []);
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => { reducedMotion.current = motion.matches; pointer.current = { x: 0, y: 0 }; if (motion.matches) scroll.current = 0; renderView(); };
    const onScroll = () => { if (visible.current && !reducedMotion.current) renderView(); };
    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => { visible.current = entries[0].isIntersecting; if (visible.current) renderView(); }, { rootMargin: '40px' }) : null;
    if (stage.current) observer?.observe(stage.current);
    update();
    motion.addEventListener('change', update);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { motion.removeEventListener('change', update); observer?.disconnect(); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (frame.current !== null) cancelAnimationFrame(frame.current); frame.current = null; };
  }, [renderView]);
  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (reducedMotion.current || event.button !== 0 || (event.target as HTMLElement).closest('button, input, a')) return;
    dragging.current = { id: event.pointerId, x: event.clientX, angle: angle.current };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.classList.add('mt-dragging');
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (reducedMotion.current) return;
    if (dragging.current?.id === event.pointerId) { angle.current = clamp(dragging.current.angle + (event.clientX - dragging.current.x) * 0.25, -55, 55); pointer.current = { x: 0, y: 0 }; }
    else if (event.pointerType === 'mouse' && stage.current) {
      const rect = stage.current.getBoundingClientRect();
      pointer.current = { x: ((event.clientX - rect.left) / rect.width - 0.5) * 9, y: ((event.clientY - rect.top) / rect.height - 0.5) * -7 };
    } else return;
    renderView();
  }
  function stopDrag(event: PointerEvent<HTMLDivElement>) {
    if (dragging.current?.id !== event.pointerId) return;
    dragging.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    event.currentTarget.classList.remove('mt-dragging');
  }
  function reset() { angle.current = INITIAL_ANGLE; pointer.current = { x: 0, y: 0 }; renderView(); }

  return <div className={`mt-scene ${demo ? 'mt-demo-connected' : ''}`}>
    <div className="mt-scene-stage" ref={stage} onPointerDown={startDrag} onPointerMove={move} onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={event => { dragging.current = null; event.currentTarget.classList.remove('mt-dragging'); }} onPointerLeave={() => { if (!dragging.current) { pointer.current = { x: 0, y: 0 }; renderView(); } }}>
      <div className="mt-signal-network" aria-hidden="true"><div className="mt-signal-track mt-signal-track-one" /><div className="mt-signal-track mt-signal-track-two" /><span className="mt-signal-person mt-signal-person-one">M</span><span className="mt-signal-person mt-signal-person-two">R</span><span className="mt-signal-dot" /></div>
      <div className="mt-phone-shadow" aria-hidden="true" /><div className="mt-phone-anchor"><div className="mt-device" ref={phone}>
        <div className="mt-device-back" aria-hidden="true"><div className="mt-back-camera"><i /><i /></div><ArrowUpRight size={76} /></div>
        {[-12, -8, -4, 0, 4, 8, 12].map(depth => <div className="mt-device-depth" style={{ transform: `translateZ(${depth}px)` }} key={depth} aria-hidden="true" />)}
        <div className="mt-device-side-button" aria-hidden="true" /><div className="mt-device-front"><div className={`mt-phone-screen ${variant === 'concept' ? 'mt-phone-screen-concept' : ''}`}>
          <div className="mt-phone-status" aria-hidden="true"><span>9:41</span><div><Signal size={13} /><BatteryFull size={19} /></div></div><div className="mt-phone-island" aria-hidden="true" />
          <div className="mt-phone-logo"><ArrowUpRight size={18} /> monotap.</div>
          {variant === 'concept' ? <>
            <div className="mt-concept-heading"><span>YOUR PEOPLE. WITHIN REACH.</span><p>Your circle.</p></div>
            <div className="mt-concept-list"><div className="mt-concept-contact"><span className="mt-concept-avatar">T</span><div><span>ONE-TAP CONTACT</span><strong>Trusted contact</strong><p>0967 026 0645</p></div></div><div className="mt-concept-local"><LockKeyhole size={14} /><span>Contact details stay on this device.</span></div></div>
            <div className="mt-concept-call-area"><span>A LITTLE TAP.</span><button className="mt-phone-call mt-concept-call" aria-label="Try the call button preview" aria-pressed={demo} onClick={() => setDemo(value => !value)}><span>{demo ? 'You’ve got this' : 'Call contact'}</span><Phone size={25} strokeWidth={1.7} /></button></div>
            <div className="mt-concept-allowance"><strong>Two call uses.</strong><span>Every 24 hours.</span></div>
          </> : <>
          <p className="mt-phone-greeting">You’re one<br />tap away.</p>
          <div className="mt-phone-contact"><span className="mt-phone-contact-label">YOUR TRUSTED CONTACT</span><strong>Trusted contact</strong><span className="mt-phone-number">0967 026 0645</span></div>
          <div className="mt-phone-call-field"><div className="mt-call-ripple mt-call-ripple-one" aria-hidden="true" /><div className="mt-call-ripple mt-call-ripple-two" aria-hidden="true" /><div className="mt-call-ripple mt-call-ripple-three" aria-hidden="true" /><button className="mt-phone-call" aria-label="Try the call button preview" aria-pressed={demo} onClick={() => setDemo(value => !value)}><Phone size={42} strokeWidth={1.5} /><span>{demo ? 'You’ve got this' : 'Call contact'}</span></button></div>
          <div className="mt-phone-quota"><span /><strong>2 call uses</strong><span>Every 24 hours</span></div>
          </>}
          <p className="mt-phone-preview-note" aria-live="polite">{demo ? 'A little tap. A little reassurance.' : 'Preview only. Give the button a tap.'}</p><div className="mt-phone-home-bar" aria-hidden="true" />
        </div></div>
      </div></div>
    </div>
    <div className="mt-scene-controls"><div><span id={hintId}>Drag to explore</span><label htmlFor={controlId}>Rotate phone</label></div><input id={controlId} ref={slider} aria-describedby={hintId} type="range" min="-55" max="55" defaultValue={INITIAL_ANGLE} onChange={event => { angle.current = Number(event.target.value); pointer.current = { x: 0, y: 0 }; renderView(); }} /><button onClick={reset}><RotateCcw size={15} /> Reset view</button></div>
  </div>;
}
