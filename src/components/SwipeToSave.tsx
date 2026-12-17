import { useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';

export function SwipeToSave({ disabled, onComplete, label = 'Swipe right to save changes', actionLabel = 'Save changes' }: { disabled: boolean; onComplete: () => void; label?: string; actionLabel?: string }) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; start: number; max: number } | null>(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  function reset() {
    drag.current = null;
    setDragging(false);
    setOffset(0);
  }
  return <div ref={track} className="relative mx-auto flex h-10 w-full max-w-[230px] items-center overflow-hidden rounded-full border border-[var(--fw-primary)]/20 bg-[var(--fw-primary-soft)]">
    <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center pl-8 text-xs font-medium text-[var(--fw-primary)]">
      {disabled ? 'Saving…' : label}
    </span>
    <button type="button" disabled={disabled} aria-label={actionLabel}
      className="relative z-10 ml-1 grid size-8 shrink-0 touch-pan-y place-items-center rounded-full bg-[var(--fw-primary)] text-white disabled:opacity-60"
      style={{ transform: 'translateX(' + offset + 'px)', transition: dragging ? 'none' : 'transform 180ms ease' }}
      onPointerDown={e => {
        if (disabled || e.button !== 0 || !track.current) return;
        const max = Math.max(0, track.current.clientWidth - e.currentTarget.offsetWidth - 8);
        drag.current = { id: e.pointerId, start: e.clientX, max };
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
      }}
      onPointerMove={e => {
        const d = drag.current;
        if (d?.id === e.pointerId) setOffset(Math.max(0, Math.min(d.max, e.clientX - d.start)));
      }}
      onPointerUp={e => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const complete = d.max > 0 && e.clientX - d.start >= d.max * 0.8;
        reset();
        if (complete) onComplete();
      }}
      onPointerCancel={reset} onLostPointerCapture={() => { if (drag.current) reset(); }}
      onClick={e => { if (e.detail === 0) onComplete(); }}>
      <ArrowRight size={17} aria-hidden/>
    </button>
  </div>;
}
