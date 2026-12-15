import { swipeAction, pullDistance } from '../lib/gestures';
import { useRef, useState, type ReactNode } from 'react';
import { ArrowLeftRight, Briefcase, Car, CreditCard, HeartPulse, House, Lightbulb, Popcorn, ShoppingBag, ShoppingCart, Tag, Utensils } from 'lucide-react';

const symbols = [
  [/grocer/i, ShoppingCart], [/food|dining/i, Utensils], [/transport|fuel|travel/i, Car],
  [/health|medic/i, HeartPulse], [/rent|home|housing/i, House], [/utilit|bill/i, Lightbulb],
  [/entertain/i, Popcorn], [/shop/i, ShoppingBag], [/salary|income/i, Briefcase],
  [/transfer/i, ArrowLeftRight], [/card/i, CreditCard],
] as const;

export function CategoryIcon({name, color}: {name: string; color?: string}) {
  const Icon = symbols.find(([pattern]) => pattern.test(name))?.[1] ?? Tag;
  const ink = color && /^#[0-9a-f]{6}$/i.test(color) ? color : '#64748b';
  return <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-xl" style={{color:ink,backgroundColor:ink+'1c'}}>
    <Icon size={17}/>
  </span>;
}

export function SwipeRow({children, edit, remove, disabled}: {
  children: ReactNode; edit: () => void; remove: () => void; disabled: boolean;
}) {
  const start = useRef<{x:number;y:number} | null>(null);
  const [offset,setOffset] = useState(0);
  function reset() { start.current = null; setOffset(0); }
  return <div className="relative touch-pan-y overflow-hidden"
    onTouchStart={e => {
      const t = e.touches[0];
      if (disabled || e.touches.length !== 1 || (e.target as Element).closest('button')) return reset();
      start.current = {x:t.clientX,y:t.clientY};
    }}
    onTouchMove={e => {
      if (!start.current) return;
      const t = e.touches[0], dx = t.clientX - start.current.x;
      if (e.touches.length !== 1 || Math.abs(t.clientY-start.current.y) > Math.abs(dx)+6) return reset();
      setOffset(Math.max(-100, Math.min(100, dx)));
    }}
    onTouchCancel={reset}
    onTouchEnd={() => {
      const direction = swipeAction(offset);
      const action = direction === 'edit' ? edit : direction === 'recycle' ? remove : null;
      reset();
      if (action && !disabled) action();
    }}>
    {!!offset && <div aria-hidden className={'absolute inset-0 flex items-center px-4 text-xs font-semibold text-white '+(offset>0?'bg-blue-600':'justify-end bg-red-600')}>
      {offset>0?'Edit':'Recycle'}
    </div>}
    <div className="space-y-2 bg-white p-3 dark:bg-[#101C2E]" style={{transform:'translateX('+offset+'px)'}}>{children}</div>
  </div>;
}

export function PullRefresh({children,refresh}: {children:ReactNode;refresh:()=>Promise<void>}) {
  const origin = useRef<{x:number;y:number}|null>(null);
  const [distance,setDistance] = useState(0);
  const [busy,setBusy] = useState(false);
  const cancel = () => { origin.current=null; setDistance(0); };
  return <div onTouchStart={e => {
    origin.current = !busy && window.scrollY <= 0 && e.touches.length===1 ? {x:e.touches[0].clientX, y:e.touches[0].clientY} : null;
  }} onTouchMove={e => {
    if (origin.current===null) return;
    const dy=pullDistance(e.touches[0].clientX-origin.current.x,e.touches[0].clientY-origin.current.y);
    if (window.scrollY>0 || dy===null || e.touches.length!==1) return cancel();
    setDistance(dy);
  }} onTouchCancel={cancel} onTouchEnd={() => {
    if (distance>=95 && !busy) {
      setBusy(true);
      void refresh().finally(()=>setBusy(false));
    }
    cancel();
  }}>
    {(distance>12 || busy) && <div role="status" className="fixed inset-x-0 top-16 z-40 mx-auto w-fit rounded-full bg-blue-700 px-4 py-2 text-sm text-white shadow-lg">
      {busy?'Refreshing…':distance>=95?'Release to refresh':'Pull to refresh'}
    </div>}
    {children}
  </div>;
}
