import { useId, type CSSProperties } from 'react';
import type { AccountRecord } from '../../shared/types';
import { BankLogo, bankLogoForName } from './BankLogo';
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

export function CreditCardFaces({ accounts }: { accounts: AccountRecord[] }) {
  const cards = accounts.filter(account => account.type === 'CREDIT_CARD' && !account.archived);
  return <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
    {cards.map(card => {
      const { color, ink } = cardInk(card.cardColor);
      const logo = bankLogoForName(card.institution);
      return <article key={card.id} aria-label={`${card.institution} ${card.cardVariant ?? 'credit card'}`}
        className="credit-face" style={{ '--card-color': color, '--card-ink': ink } as CSSProperties}>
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
          <div className="credit-face-holder"><small>Cardholder</small><span>{card.name}</span></div>
          {card.validThru && <div className="credit-face-expiry"><small>Valid thru</small><span>{card.validThru}</span></div>}
        </div>
      </article>;
    })}
  </div>;
}
