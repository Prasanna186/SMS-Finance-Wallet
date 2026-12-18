import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import type { AccountRecord, CategoryRecord } from '../../shared/types';
import {
  emptyTransactionFilters, type FilterMethod, type FilterType, type TransactionFilters,
} from '../lib/transactionFilters';
import { SwipeToSave } from './SwipeToSave';

type Page = 'root' | 'accounts' | 'categories' | 'methods' | 'cards';

function toggle<T>(items: T[], item: T): T[] {
  return items.includes(item) ? items.filter(value => value !== item) : [...items, item];
}

export function TransactionFilterDropdown({ anchorRef, value, accounts, categories, onApply, onClose }: {
  anchorRef: RefObject<HTMLButtonElement | null>;
  value: TransactionFilters;
  accounts: AccountRecord[];
  categories: CategoryRecord[];
  onApply: (filters: TransactionFilters) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<TransactionFilters>(value);
  const [page, setPage] = useState<Page>('root');
  const [position, setPosition] = useState<{ left: number; width: number; maxHeight: number; top?: number; bottom?: number } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    function place() {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const viewport = window.visualViewport;
      const leftEdge = viewport?.offsetLeft ?? 0;
      const topEdge = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const margin = 12;
      const gap = 8;
      const panelWidth = Math.max(0, Math.min(page === 'root' ? 320 : 540, width - margin * 2));
      const left = Math.max(leftEdge + margin, Math.min(rect.right - panelWidth, leftEdge + width - panelWidth - margin));
      const below = topEdge + height - rect.bottom - gap - margin;
      const above = rect.top - gap - topEdge - margin;
      let next: NonNullable<typeof position>;
      if (below < 220 && above > below && above >= 160) {
        next = { left, width: panelWidth, bottom: window.innerHeight - rect.top + gap, maxHeight: above };
      } else if (below >= 160) {
        next = { left, width: panelWidth, top: rect.bottom + gap, maxHeight: below };
      } else {
        next = { left, width: panelWidth, top: topEdge + margin, maxHeight: Math.max(0, height - margin * 2) };
      }
      setPosition(previous => previous && Object.keys(next).every(key =>
        previous[key as keyof typeof previous] === next[key as keyof typeof next]) &&
        Object.keys(previous).length === Object.keys(next).length ? previous : next);
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [anchorRef, page]);

  useEffect(() => {
    function outside(event: PointerEvent) {
      const target = event.target as Element | null;
      if (target && !panel.current?.contains(target) && !target.closest('[data-transaction-filter-trigger]')) closeRef.current();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') closeRef.current();
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, []);

  function toggleType(type: FilterType) {
    setDraft(d => ({ ...d, types: toggle(d.types, type) }));
  }
  function toggleMethod(method: FilterMethod) {
    setDraft(d => ({ ...d, methods: toggle(d.methods, method), cardIds: method === 'card' ? [] : d.cardIds }));
  }
  function toggleCard(id: string) {
    setDraft(d => ({
      ...d, methods: d.methods.includes('card') ? d.methods : [...d.methods, 'card'],
      cardIds: toggle(d.cardIds, id),
    }));
  }
  function check(label: string, checked: boolean, action: () => void, key?: string) {
    return <label key={key} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm hover:bg-[var(--fw-secondary-soft)]">
      <input type="checkbox" checked={checked} onChange={action} className="size-4 shrink-0 accent-[var(--fw-secondary)]"/>
      <span className="min-w-0 break-words">{label}</span>
    </label>;
  }
  function branch(label: string, next: Page) {
    return <button type="button" onClick={() => setPage(next)} aria-expanded={page === next}
      className={'flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-sm hover:bg-[var(--fw-secondary-soft)] ' +
        (page === next ? 'bg-[var(--fw-secondary-soft)] text-[var(--fw-secondary)]' : '')}>
      {label}<ChevronRight size={16} className="shrink-0"/>
    </button>;
  }
  const titles: Record<Exclude<Page, 'root'>, string> = {
    accounts: 'Accounts', categories: 'Categories', methods: 'Payment method', cards: 'Cards',
  };
  const cards = accounts.filter(a => a.type === 'CREDIT_CARD');

  return createPortal(<div id="transaction-filters" ref={panel} role="dialog" aria-label="Transaction filters"
    style={position ? { position: 'fixed', ...position } : { position: 'fixed', visibility: 'hidden' }}
    className="z-[60] flex flex-col overflow-hidden rounded-[24px] border border-[var(--fw-border)] bg-[var(--fw-surface)] p-3 shadow-xl">
    <div className="min-h-0 overflow-y-auto overscroll-contain">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--fw-border)] pb-2">
        <h2 className="text-sm font-semibold">Filter transactions</h2>
        <button type="button" className="px-2 py-1 text-xs font-medium text-[var(--fw-secondary)]"
          onClick={() => { setDraft(emptyTransactionFilters()); setPage('root'); }}>Clear</button>
      </div>
      <div className={'grid gap-3 pt-2 ' + (page !== 'root' ? 'sm:grid-cols-2' : '')}>
        <div className={page === 'root' ? '' : 'hidden sm:block'}>
          {check('Income', draft.types.includes('income'), () => toggleType('income'))}
          {check('Expenses', draft.types.includes('expense'), () => toggleType('expense'))}
          {branch('Accounts', 'accounts')}
          {branch('By categories', 'categories')}
          {branch('Payment method', 'methods')}
          {check('Account transfer', draft.types.includes('transfer'), () => toggleType('transfer'))}
          {check('Goal funding', draft.types.includes('goal'), () => toggleType('goal'))}
          {check('Cash', draft.methods.includes('cash'), () => toggleMethod('cash'))}
        </div>
        {page !== 'root' && <div className="min-w-0 rounded-xl border border-[var(--fw-border)] p-2">
          <div className="mb-1 flex items-center gap-1">
            <button type="button" aria-label="Back to previous filters" onClick={() => setPage(page === 'cards' ? 'methods' : 'root')}
              className="grid size-8 place-items-center rounded-full hover:bg-[var(--fw-secondary-soft)]"><ArrowLeft size={16}/></button>
            <h3 className="text-sm font-semibold">{titles[page]}</h3>
          </div>
          {page === 'accounts' && (accounts.length ? accounts.map(a =>
            check(a.name, draft.accountIds.includes(a.id), () => setDraft(d => ({ ...d, accountIds: toggle(d.accountIds, a.id) })), a.id)
          ) : <p className="px-2 py-2 text-xs">No accounts available.</p>)}
          {page === 'categories' && (categories.length ? categories.map(c =>
            check(c.name, draft.categoryIds.includes(c.id), () => setDraft(d => ({ ...d, categoryIds: toggle(d.categoryIds, c.id) })), c.id)
          ) : <p className="px-2 py-2 text-xs">No categories available.</p>)}
          {page === 'methods' && <>
            {check('UPI', draft.methods.includes('upi'), () => toggleMethod('upi'))}
            <div className="flex items-center justify-between">
              {check('Cards', draft.methods.includes('card'), () => toggleMethod('card'))}
              <button type="button" aria-label="Choose cards" onClick={() => {
                setDraft(d => ({ ...d, methods: d.methods.includes('card') ? d.methods : [...d.methods, 'card'] }));
                setPage('cards');
              }} className="grid size-9 place-items-center rounded-lg hover:bg-[var(--fw-secondary-soft)]"><ChevronRight size={16}/></button>
            </div>
            {check('Cash', draft.methods.includes('cash'), () => toggleMethod('cash'))}
          </>}
          {page === 'cards' && (cards.length ? <>
            {check('All cards', draft.methods.includes('card') && !draft.cardIds.length, () => setDraft(d => ({
              ...d, methods: d.methods.includes('card') && !d.cardIds.length ? d.methods.filter(m => m !== 'card') : [...new Set([...d.methods, 'card' as const])], cardIds: [],
            })))}
            {cards.map(a => check(a.name, draft.cardIds.includes(a.id), () => toggleCard(a.id), a.id))}
          </> : <p className="px-2 py-2 text-xs">No cards available.</p>)}
        </div>}
      </div>
    </div>
    <div className="mt-3 shrink-0 border-t border-[var(--fw-border)] pt-3">
      <SwipeToSave disabled={false} label="Swipe right to apply filters" actionLabel="Apply filters" onComplete={() => onApply(draft)}/>
    </div>
  </div>, document.body);
}
