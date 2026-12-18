import { useId, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { AccountRecord } from '../../shared/types';
import { cardUtilization } from '../../shared/cardUtilization';
import { budgetProgressClip, budgetProgressGradient } from '../../shared/budgetProgressGradient';
import { getNextMonthlyOccurrence } from '../../shared/financeEngine';
import { formatInrFromPaise, formatShortDate } from '../lib/format';
import { BankLogo, bankLogoForName } from './BankLogo';
import { SwipeRow } from './MobileControls';
import { InsertCardSheet } from './InsertCardSheet';
import { DeleteAccountDialog } from './HomeAccountCard';
import './CreditCardFaces.css';

function cardInk(hex?: string) {
  const color = /^#[\da-f]{6}$/i.test(hex ?? '') ? hex! : '#0B1F4D';
  const rgb = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  return { color, ink: luminance > 0.38 ? '#172033' : '#ffffff' };
}

function CardChip() {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return <svg viewBox="0 0 64 48" className="credit-face-chip" aria-hidden="true">
    <defs><linearGradient id={id} x1="0" x2="1" y1="0" y2="1">
      <stop stopColor="#fff1b1"/><stop offset=".35" stopColor="#d6aa4a"/><stop offset=".65" stopColor="#f4d786"/><stop offset="1" stopColor="#9b7127"/>
    </linearGradient></defs>
    <rect x="1" y="1" width="62" height="46" rx="8" fill={`url(#${id})`} stroke="#8a672d" strokeWidth="1.5"/>
    <g fill="none" stroke="#8c692e" strokeWidth="1.5">
      <path d="M1 15h19l6 8v3l-6 8H1M63 15H44l-6 8v3l6 8h19M20 1v14M44 1v14M20 34v13M44 34v13"/>
      <rect x="26" y="15" width="12" height="19" rx="4"/>
    </g>
  </svg>;
}

function Contactless() {
  return <svg viewBox="0 0 28 32" className="credit-face-contactless" aria-label="Contactless" role="img" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M4 12q4 4 0 8M9 8q8 8 0 16M14 4q12 12 0 24"/>
  </svg>;
}

function NetworkMark({ network }: { network?: AccountRecord['cardNetwork'] }) {
  if (!network) return null;
  if (network === 'Mastercard') return <span className="credit-face-network mastercard-mark" aria-label="Mastercard"><i/><i/></span>;
  return <span className={'credit-face-network ' + (network === 'Visa' ? 'visa-mark' : '')}>{network}</span>;
}

function CreditCardFace({ card, hidden, dateFormat }: {
  card: AccountRecord; hidden: boolean; dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
}) {
  const [flipped, setFlipped] = useState(false);
  const gesture = useRef<{ x: number; y: number } | null>(null);
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null);
  const { color, ink } = cardInk(card.cardColor);
  const logo = bankLogoForName(card.institution);
  const usage = cardUtilization(card.currentBalancePaise ?? card.openingBalancePaise, card.creditLimitPaise);
  const due = card.dueDay && card.dueDay >= 1 && card.dueDay <= 31
    ? getNextMonthlyOccurrence(card.dueDay).isoDate : null;
  const money = (amount: number | null) => amount === null ? 'Not set' : formatInrFromPaise(amount, hidden);
  function endGesture(event: PointerEvent<HTMLDivElement>) {
    const start = gesture.current;
    gesture.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.hypot(dx, dy) < 12) {
      const previous = lastTap.current;
      const now = Date.now();
      if (previous && now - previous.time < 350 && Math.hypot(start.x - previous.x, start.y - previous.y) < 32) {
        lastTap.current = null;
        setFlipped(value => !value);
      } else lastTap.current = { time: now, ...start };
    } else lastTap.current = null;
  }
  return <div className={'credit-card-flipper' + (flipped ? ' is-flipped' : '')} role="button" tabIndex={0}
    aria-label={`${card.institution} ${card.cardVariant ?? 'credit card'}, ${flipped ? 'back' : 'front'}. Press Enter to flip.`}
    onKeyDown={event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); setFlipped(value => !value); }
    }}
    onPointerDown={event => {
      if (event.button !== 0 || !event.isPrimary) return;
      gesture.current = { x: event.clientX, y: event.clientY };
    }} onPointerUp={endGesture} onPointerCancel={() => { gesture.current = null; lastTap.current = null; }}
    style={{ '--card-color': color, '--card-ink': ink } as CSSProperties}>
    <div className="credit-card-rotator">
      <article className="credit-face credit-face-front" aria-hidden={flipped}>
        <div className="credit-face-top">
          <div className="credit-face-bank"><BankLogo slug={logo?.slug} size={30}/><span>{card.institution}</span></div>
          <NetworkMark network={card.cardNetwork}/>
        </div>
        <div className="credit-face-middle">
          <div className="credit-face-emv"><CardChip/><Contactless/></div>
          <span className="credit-face-type">{card.cardVariant || 'Credit card'}</span>
          <span aria-hidden="true" className="credit-face-spacer"/>
        </div>
        <div className="credit-face-number" aria-label={`Card ending in ${card.accountMask.slice(-4)}`}>
          <span aria-hidden="true">****</span><span aria-hidden="true">****</span><span aria-hidden="true">****</span><span aria-hidden="true">{card.accountMask.slice(-4) || '****'}</span>
        </div>
        <div className="credit-face-bottom">
          <div className="credit-face-holder"><span>{card.name}</span></div>
          {card.validThru && <div className="credit-face-expiry"><small>Valid thru</small><span>{card.validThru}</span></div>}
        </div>
      </article>
      <article className="credit-face credit-face-back" aria-hidden={!flipped}>
        <div className="credit-back-content">
          <div className="credit-back-limits">
            <div><small>Total limit</small><strong>{money(usage.limit)}</strong></div>
            <div><small>Used limit</small><strong>{money(usage.outstanding)}</strong></div>
          </div>
          <div className="credit-back-progress" role="progressbar" aria-label="Credit limit used"
            aria-valuenow={hidden || usage.percent === null ? undefined : Math.min(100, Math.round(usage.percent))}>
            <div style={{ backgroundImage: budgetProgressGradient, clipPath: budgetProgressClip(hidden ? 0 : usage.percent ?? 0) }}/>
          </div>
          <div className="credit-back-stats">
            <div><small>Available limit</small><strong>{money(usage.available)}</strong></div>
            <div><small>Used</small><strong>{hidden ? '•••' : usage.percent === null ? '—' : `${Number(usage.percent.toFixed(1))}%`}</strong></div>
            <div><small>Due date</small><strong>{due ? formatShortDate(due, dateFormat) : 'Not set'}</strong></div>
          </div>
        </div>
        <div className="credit-back-signature" aria-label="CVV placeholder">
          <span aria-hidden="true" className="credit-back-signature-lines"/>
          <span className="credit-back-cvv">CVV <b>{card.cardNetwork === 'Amex' ? '••••' : '•••'}</b></span>
        </div>
        <div className="credit-back-stripe" aria-hidden="true"/>
      </article>
    </div>
  </div>;
}

export function CreditCardFaces({ accounts, hidden = false, dateFormat = 'DD/MM/YYYY', onUpdated }: {
  accounts: AccountRecord[]; hidden?: boolean; dateFormat?: 'DD/MM/YYYY' | 'YYYY-MM-DD'; onUpdated: () => Promise<void>;
}) {
  const [panel, setPanel] = useState<{ kind: 'edit' | 'delete'; card: AccountRecord } | null>(null);
  const cards = accounts.filter(account => account.type === 'CREDIT_CARD' && !account.archived);
  return <><div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
    {cards.map(card => <div key={card.id} className="credit-card-swipe-shell">
      <SwipeRow compact reverseActions disabled={!!panel} label={card.name + ' credit card'}
        edit={() => setPanel({ kind: 'edit', card })} remove={() => setPanel({ kind: 'delete', card })}>
        <CreditCardFace card={card} hidden={hidden} dateFormat={dateFormat}/>
      </SwipeRow>
    </div>)}
  </div>
    {panel?.kind === 'edit' && <InsertCardSheet editing={panel.card} onClose={() => setPanel(null)} onSaved={onUpdated}/>}
    {panel?.kind === 'delete' && <DeleteAccountDialog account={panel.card} itemLabel="card"
      onClose={() => setPanel(null)} onDeleted={() => { setPanel(null); void onUpdated(); }}/>}
  </>;
}
