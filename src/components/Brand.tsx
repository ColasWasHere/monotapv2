import { ArrowUpRight } from 'lucide-react';

export default function Brand({ compact = false, destination = '#' }: { compact?: boolean; destination?: string }) {
  return <a className="brand" href={destination} aria-label="Monotap home"><span className="brand-mark"><ArrowUpRight size={23} strokeWidth={2.5} /></span>{!compact && <span>monotap<span className="brand-dot">.</span></span>}</a>;
}
