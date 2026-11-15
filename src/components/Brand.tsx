export default function Brand({ compact = false, destination = '#' }: { compact?: boolean; destination?: string }) {
  return <a className="brand" href={destination} aria-label="Monotap home"><span className="brand-mark"><img src="/icon.svg" width={30} height={30} alt="" /></span>{!compact && <span>monotap<span className="brand-dot">.</span></span>}</a>;
}
