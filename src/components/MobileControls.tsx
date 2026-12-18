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

export function SwipeRow({children, edit, remove, disabled, compact=false, reverseActions=false, label='Transaction'}: {
  children: ReactNode; edit: () => void; remove: () => void; disabled: boolean; compact?: boolean; reverseActions?: boolean; label?: string;
}) {
  const pointer = useRef<{id:number; x:number; y:number; horizontal:boolean} | null>(null);
  const suppressTap = useRef(false);
  const [offset,setOffset] = useState(0);
  const [open,setOpen] = useState(false);
  function close() {
    pointer.current = null;
    setOffset(0);
    setOpen(false);
  }
  const shift = open ? -104 : offset;
  return <div className="relative overflow-hidden" tabIndex={reverseActions && !disabled ? 0 : undefined}
    role={reverseActions ? 'group' : undefined} aria-label={reverseActions ? label + '. Left arrow to edit, right arrow to delete.' : undefined}
    onKeyDown={e=>{
      if(e.key==='Escape') close();
      if (reverseActions && !disabled && (e.key==='ArrowLeft' || e.key==='ArrowRight')) {
        e.preventDefault();
        if (e.key==='ArrowLeft') edit(); else remove();
      }
    }}>
    {open && <button type="button" disabled={disabled}
      className="absolute inset-y-0 right-0 w-[104px] bg-red-600 text-sm font-semibold text-white"
      onClick={()=>{close();remove();}}>Recycle</button>}
    {!open && !!offset && <div aria-hidden className={'absolute inset-0 flex items-center px-3 text-xs font-semibold text-white '+(offset>0 ? (reverseActions?'bg-red-600':'bg-blue-600') : (reverseActions?'justify-end bg-blue-600':'justify-end bg-red-600'))}>
      {offset>0 ? (reverseActions?'Delete':'Edit') : (reverseActions?'Edit':'Recycle')}
    </div>}
    <div className={'relative select-none bg-white dark:bg-[#101C2E] '+(compact?'':'space-y-2 p-3')}
      style={{touchAction:'pan-y', transform:'translateX('+shift+'px)', cursor:offset?'grabbing':'grab'}}
      onPointerDown={e=>{
        if (!e.isPrimary || e.button!==0 || disabled) return;
        suppressTap.current=false;
        pointer.current={id:e.pointerId,x:e.clientX,y:e.clientY,horizontal:false};
        // Capture on the original control so a normal tap still activates it.
        (e.target as Element).setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        const p=pointer.current;
        if (!p || p.id!==e.pointerId) return;
        const dx=e.clientX-p.x, dy=e.clientY-p.y;
        if (!p.horizontal) {
          if (Math.max(Math.abs(dx),Math.abs(dy))<7) return;
          suppressTap.current=true;
          if (Math.abs(dx)<=Math.abs(dy)*1.3) return close();
          p.horizontal=true;
        }
        setOffset(Math.max(-104,Math.min(104,dx)));
      }}
      onPointerUp={e=>{
        const p=pointer.current;
        if (!p || p.id!==e.pointerId) return;
        pointer.current=null;
        if (!p.horizontal) return;
        const action=swipeAction(e.clientX-p.x);
        const wasOpen=open;
        close();
        if (disabled || wasOpen) return;
        if (reverseActions) {
          if (action==='edit') remove();
          if (action==='recycle') edit();
          return;
        }
        if (action==='edit') edit();
        if (action==='recycle') setOpen(true);
      }}
      onPointerCancel={close}
      onLostPointerCapture={e=>{ if(pointer.current?.id===e.pointerId) close(); }}
      onClickCapture={e=>{
        if (e.detail && suppressTap.current) {
          e.preventDefault(); e.stopPropagation(); suppressTap.current=false;
        } else if (open) {
          e.preventDefault(); e.stopPropagation(); close();
        }
      }}>{children}</div>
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
