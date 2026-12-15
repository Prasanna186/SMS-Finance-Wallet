import { cardBilling } from '../../shared/cardBilling.ts';
import { walletDate } from '../../shared/financeEngine.ts';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Lock,
  Palette,
  Pencil,
  Plus,
  ReceiptIndianRupee,
  RotateCw,
  ShoppingBag,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AccountRecord,
  CategoryRecord,
  TransactionRecord,
} from '../../shared/types.ts';
import {
  getCreditCardDueAlerts,
  getCreditCardTypesForBank,
  getNextMonthlyOccurrence,
  INDIAN_BANK_NAMES,
  inferCardNetworkFromVariant,
  normalizeCardColor,
  normalizeCardMonthYear,
} from '../../shared/financeEngine.ts';
import { api } from '../lib/api.ts';
import { formatInrFromPaise, formatShortDate } from '../lib/format.ts';
import { AnimatedInr, AnimatedPercent } from './AnimatedNumber.tsx';
import { RadialGauge } from './Charts.tsx';

interface CreditCardsViewProps {
  accounts: AccountRecord[];
  transactions: TransactionRecord[];
  categories: CategoryRecord[];
  hideBalances: boolean;
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  onGoToAccounts: () => void;
  onRefresh: () => void;
}

const NETWORKS: Array<NonNullable<AccountRecord['cardNetwork']>> = [
  'Visa',
  'Mastercard',
  'RuPay',
  'Amex',
  'Other',
];

export interface CardColorPreset {
  name: string;
  hex: string;
}

const CARD_COLOR_PALETTE: CardColorPreset[] = [
  { name: 'Deep Navy', hex: '#0B1F4D' },
  { name: 'Royal Sapphire', hex: '#1D4ED8' },
  { name: 'Obsidian Slate', hex: '#0F172A' },
  { name: 'Emerald Reserve', hex: '#065F46' },
  { name: 'Crimson Ruby', hex: '#991B1B' },
  { name: 'Imperial Burgundy', hex: '#6B1D45' },
  { name: 'Titanium Teal', hex: '#0F4C5C' },
  { name: 'Burnished Gold', hex: '#92400E' },
  { name: 'Platinum Silver', hex: '#CBD5E1' },
  { name: 'Amethyst Plum', hex: '#4C1D95' },
  { name: 'Copper Bronze', hex: '#7C2D12' },
  { name: 'Ocean Cobalt', hex: '#0369A1' },
];

const FALLBACK_COLORS = ['#0B1F4D', '#1B428A', '#101C2E', '#065F46'];

function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return { r, g, b };
}

function mixHex(hex: string, target: { r: number; g: number; b: number }, ratio: number): string {
  const src = parseHexRgb(hex);
  const r = Math.round(src.r * (1 - ratio) + target.r * ratio);
  const g = Math.round(src.g * (1 - ratio) + target.g * ratio);
  const b = Math.round(src.b * (1 - ratio) + target.b * ratio);
  return `#${[r, g, b].map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('')}`;
}

function getRelativeLuminance(hex: string): number {
  const { r, g, b } = parseHexRgb(hex);
  const [rs, gs, bs] = [r / 255, g / 255, b / 255].map((v) =>
    v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

interface CardVisualStyle {
  baseHex: string;
  gradientBg: string;
  isLightSurface: boolean;
  primaryText: string;
  mutedText: string;
  dividerClass: string;
  surfaceBorder: string;
  panelBg: string;
}

function buildCardVisualStyle(rawColor: string | undefined, index: number): CardVisualStyle {
  const baseHex =
    normalizeCardColor(rawColor) ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length];
  const highlight = mixHex(baseHex, { r: 255, g: 255, b: 255 }, 0.2);
  const shadow = mixHex(baseHex, { r: 4, g: 9, b: 20 }, 0.42);
  const isLightSurface = getRelativeLuminance(baseHex) > 0.45;

  return {
    baseHex,
    gradientBg: `linear-gradient(135deg, ${highlight} 0%, ${baseHex} 52%, ${shadow} 100%)`,
    isLightSurface,
    primaryText: isLightSurface ? 'text-[#0F172A]' : 'text-white',
    mutedText: isLightSurface ? 'text-[#334155]' : 'text-white/75',
    dividerClass: isLightSurface ? 'border-[#0F172A]/15' : 'border-white/15',
    surfaceBorder: isLightSurface ? 'border-[#0F172A]/20' : 'border-white/20',
    panelBg: isLightSurface ? 'bg-white/45 border-[#0F172A]/15' : 'bg-black/25 border-white/15',
  };
}

function ordinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

function getNextDueIsoDate(dueDay?: number): string | null {
  if (!dueDay || dueDay < 1 || dueDay > 28) return null;
  const now = new Date();
  const candidate = new Date(now.getFullYear(), now.getMonth(), dueDay);
  if (candidate.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) {
    candidate.setMonth(candidate.getMonth() + 1);
  }
  const y = candidate.getFullYear();
  const m = String(candidate.getMonth() + 1).padStart(2, '0');
  const d = String(candidate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function deriveCardValidDates(card: Pick<AccountRecord, 'createdAt' | 'validFrom' | 'validThru'>): {
  validFrom: string;
  validThru: string;
} {
  const parsedCreated = card.createdAt ? new Date(card.createdAt) : new Date();
  const baseDate = Number.isNaN(parsedCreated.getTime()) ? new Date() : parsedCreated;
  const mm = String(baseDate.getMonth() + 1).padStart(2, '0');
  const yyNum = baseDate.getFullYear() % 100;
  const fallbackFrom = `${mm}/${String(yyNum).padStart(2, '0')}`;
  const fallbackThru = `${mm}/${String((yyNum + 5) % 100).padStart(2, '0')}`;
  return {
    validFrom: card.validFrom ?? fallbackFrom,
    validThru: card.validThru ?? fallbackThru,
  };
}

function sanitizeMonthYearTyping(val: string): string {
  const digits = val.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function getDefaultValidWindow(): { from: string; thru: string } {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yy = now.getFullYear() % 100;
  return {
    from: `${mm}/${String(yy).padStart(2, '0')}`,
    thru: `${mm}/${String((yy + 5) % 100).padStart(2, '0')}`,
  };
}

const GoldEmvChip: React.FC<{ chipId: string; className?: string }> = ({
  chipId,
  className = 'h-[24px] w-[34px] sm:h-[32px] sm:w-[45px]',
}) => (
  <svg
    viewBox="0 0 48 34"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 drop-shadow-[0_1.5px_2.5px_rgba(0,0,0,0.42)] ${className}`}
  >
    <defs>
      <linearGradient id={`chip-gold-${chipId}`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#FDF0BD" />
        <stop offset="28%" stopColor="#DFAD49" />
        <stop offset="52%" stopColor="#FCE9A7" />
        <stop offset="78%" stopColor="#B87E1E" />
        <stop offset="100%" stopColor="#EFD17E" />
      </linearGradient>
      <linearGradient id={`chip-sheen-${chipId}`} x1="12%" y1="0%" x2="88%" y2="100%">
        <stop offset="0%" stopColor="rgba(255,255,255,0.48)" />
        <stop offset="45%" stopColor="rgba(255,255,255,0.06)" />
        <stop offset="100%" stopColor="rgba(120,65,5,0.22)" />
      </linearGradient>
      <clipPath id={`chip-clip-${chipId}`}>
        <rect x="1.5" y="1.5" width="45" height="31" rx="5.5" />
      </clipPath>
    </defs>

    {/* Recessed outer pocket rim */}
    <rect
      x="0.5"
      y="0.5"
      width="47"
      height="33"
      rx="6.2"
      fill="rgba(28, 18, 5, 0.35)"
      stroke="rgba(255, 244, 198, 0.35)"
      strokeWidth="0.7"
    />

    {/* Brushed 24k Gold Chip Plate */}
    <rect
      x="1.5"
      y="1.5"
      width="45"
      height="31"
      rx="5.5"
      fill={`url(#chip-gold-${chipId})`}
    />
    <rect
      x="1.5"
      y="1.5"
      width="45"
      height="31"
      rx="5.5"
      fill={`url(#chip-sheen-${chipId})`}
      stroke="rgba(255, 250, 224, 0.65)"
      strokeWidth="0.75"
    />

    {/* Authentic ISO-7816-2 Contact Pad Etching */}
    <g clipPath={`url(#chip-clip-${chipId})`}>
      {/* Subtle specular bevel highlight under recessed channels */}
      <g
        transform="translate(0.45, 0.45)"
        stroke="rgba(255, 249, 220, 0.45)"
        strokeWidth="0.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="16.5" y="9" width="15" height="16" rx="3.2" />
        <path d="M1.5 11.5 H13.5 C15.2 11.5 16.5 12.6 16.5 14" />
        <path d="M1.5 22.5 H13.5 C15.2 22.5 16.5 21.4 16.5 20" />
        <path d="M46.5 11.5 H34.5 C32.8 11.5 31.5 12.6 31.5 14" />
        <path d="M46.5 22.5 H34.5 C32.8 22.5 31.5 21.4 31.5 20" />
        <path d="M19.5 1.5 V6.2 C19.5 7.8 20.6 9 22.2 9" />
        <path d="M28.5 1.5 V6.2 C28.5 7.8 27.4 9 25.8 9" />
        <path d="M19.5 32.5 V27.8 C19.5 26.2 20.6 25 22.2 25" />
        <path d="M28.5 32.5 V27.8 C28.5 26.2 27.4 25 25.8 25" />
      </g>

      {/* Recessed dark-bronze contact separation grooves */}
      <g
        stroke="rgba(104, 62, 10, 0.78)"
        strokeWidth="1.05"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="16.5" y="9" width="15" height="16" rx="3.2" />
        <path d="M1.5 11.5 H13.5 C15.2 11.5 16.5 12.6 16.5 14" />
        <path d="M1.5 22.5 H13.5 C15.2 22.5 16.5 21.4 16.5 20" />
        <path d="M46.5 11.5 H34.5 C32.8 11.5 31.5 12.6 31.5 14" />
        <path d="M46.5 22.5 H34.5 C32.8 22.5 31.5 21.4 31.5 20" />
        <path d="M19.5 1.5 V6.2 C19.5 7.8 20.6 9 22.2 9" />
        <path d="M28.5 1.5 V6.2 C28.5 7.8 27.4 9 25.8 9" />
        <path d="M19.5 32.5 V27.8 C19.5 26.2 20.6 25 22.2 25" />
        <path d="M28.5 32.5 V27.8 C28.5 26.2 27.4 25 25.8 25" />
      </g>
    </g>
  </svg>
);

const ContactlessSymbol: React.FC<{ className?: string }> = ({
  className = 'h-4 w-4 sm:h-[18px] sm:w-[18px]',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 ${className}`}
  >
    <path
      d="M5.2 15.2C6.4 13.2 6.4 10.8 5.2 8.8"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <path
      d="M8.9 17.2C10.9 14 10.9 10 8.9 6.8"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <path
      d="M12.6 19.2C15.5 14.8 15.5 9.2 12.6 4.8"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <path
      d="M16.4 21.1C20.2 15.6 20.2 8.4 16.4 2.9"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
  </svg>
);

const ContactlessWavesOverlay: React.FC<{
  lightSurface: boolean;
}> = ({ lightSurface }) => (
  <svg
    viewBox="0 0 390 246"
    fill="none"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
    className={`pointer-events-none absolute inset-0 h-full w-full ${
      lightSurface ? 'text-[#0F172A]/[0.07]' : 'text-white/[0.11]'
    }`}
  >
    {/* Subtle NFC contactless signal ripples radiating across the card foil */}
    <path
      d="M274 78 C295 104, 295 142, 274 168"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path
      d="M294 60 C324 96, 324 150, 294 186"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path
      d="M314 42 C354 88, 354 158, 314 204"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path
      d="M335 24 C385 80, 385 166, 335 222"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path
      d="M356 6 C416 72, 416 174, 356 240"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      opacity="0.6"
    />
  </svg>
);

const NetworkBadge: React.FC<{
  network?: AccountRecord['cardNetwork'];
  lightSurface?: boolean;
}> = ({ network, lightSurface = false }) => {
  const textTone = lightSurface ? 'text-[#0F172A]' : 'text-white/95';
  if (network === 'Mastercard') {
    return (
      <div className="flex items-center gap-1" aria-label="Mastercard">
        <span className="inline-flex items-center">
          <span className="h-4 w-4 rounded-full bg-[#EB001B]/95 sm:h-5 sm:w-5" />
          <span className="-ml-1.5 h-4 w-4 rounded-full bg-[#F79E1B]/90 sm:-ml-2 sm:h-5 sm:w-5" />
        </span>
      </div>
    );
  }
  if (network === 'Visa') {
    return (
      <span className={`font-display text-sm font-bold italic tracking-wider sm:text-base ${textTone}`}>
        VISA
      </span>
    );
  }
  if (network === 'RuPay') {
    return (
      <span className={`font-display inline-flex items-center gap-1 text-xs font-bold tracking-wide sm:text-sm ${textTone}`}>
        RuPay
        <span className="inline-flex flex-col gap-0.5" aria-hidden="true">
          <span className="h-0.5 w-2 rounded-xs bg-[#F97316] sm:h-1 sm:w-2.5" />
          <span className="h-0.5 w-2 rounded-xs bg-[#16A34A] sm:h-1 sm:w-2.5" />
        </span>
      </span>
    );
  }
  if (network === 'Amex') {
    return (
      <span className="rounded-sm bg-[#016FD0] px-1.5 py-0.5 text-[9px] font-bold tracking-widest uppercase text-white sm:text-[10px]">
        AMEX
      </span>
    );
  }
  return (
    <span className={`font-display text-[11px] font-semibold tracking-wider uppercase sm:text-xs ${textTone}`}>
      CARD
    </span>
  );
};

interface CardColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  id?: string;
  compact?: boolean;
}

const CardColorPicker: React.FC<CardColorPickerProps> = ({
  value,
  onChange,
  id,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const activePreset = CARD_COLOR_PALETTE.find(
    (p) => p.hex.toUpperCase() === value.toUpperCase()
  );

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`fw-input flex w-full items-center justify-between gap-2 text-left ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            className="h-5 w-5 shrink-0 rounded-md border border-black/15 shadow-xs dark:border-white/25"
            style={{ backgroundColor: value }}
          />
          <span className="truncate font-medium text-[#172033] dark:text-[#F3F6FC]">
            {activePreset ? activePreset.name : 'Custom Shade'}
          </span>
          <span className="font-mono-num shrink-0 text-xs text-[#64748B] dark:text-[#A4B1C4]">
            {value}
          </span>
        </span>
        <Palette className="h-4 w-4 shrink-0 text-[#64748B] dark:text-[#A4B1C4]" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            role="dialog"
            aria-label="Credit card color palette"
            className="absolute left-0 z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-[#E2E8F0] bg-white p-3.5 shadow-xl dark:border-[#26364D] dark:bg-[#101C2E]"
          >
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#172033] dark:text-[#F3F6FC]">
                Select Card Color Palette
              </span>
              <span className="font-mono-num text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                {value}
              </span>
            </div>

            <div className="grid grid-cols-6 gap-2">
              {CARD_COLOR_PALETTE.map((swatch) => {
                const selected = swatch.hex.toUpperCase() === value.toUpperCase();
                const isLightSwatch = getRelativeLuminance(swatch.hex) > 0.5;
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    title={`${swatch.name} (${swatch.hex})`}
                    aria-label={`${swatch.name} (${swatch.hex})`}
                    onClick={() => {
                      onChange(swatch.hex);
                      setOpen(false);
                    }}
                    style={{ backgroundColor: swatch.hex }}
                    className={`relative flex h-9 w-9 items-center justify-center rounded-lg border transition-transform hover:scale-105 ${
                      selected
                        ? 'ring-2 ring-[#2563EB] ring-offset-2 ring-offset-white dark:ring-[#5B91FF] dark:ring-offset-[#101C2E]'
                        : 'border-black/15 dark:border-white/20'
                    }`}
                  >
                    {selected && (
                      <Check
                        className={`h-4 w-4 ${isLightSwatch ? 'text-[#0F172A]' : 'text-white'}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E2E8F0] pt-2.5 dark:border-[#26364D]">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#172033] dark:text-[#F3F6FC]">
                <input
                  type="color"
                  value={value}
                  onChange={(e) => onChange(e.target.value.toUpperCase())}
                  className="h-7 w-9 cursor-pointer rounded border border-[#E2E8F0] bg-transparent p-0.5 dark:border-[#26364D]"
                />
                <span>Custom color wheel</span>
              </label>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-xs font-medium text-[#2563EB] hover:underline dark:text-[#5B91FF]"
              >
                Done
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

interface BankNameInputProps {
  value: string;
  onChange: (bank: string) => void;
  id?: string;
  compact?: boolean;
}

const BankNameInput: React.FC<BankNameInputProps> = ({
  value,
  onChange,
  id,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const filteredBanks = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return INDIAN_BANK_NAMES;
    const matches = INDIAN_BANK_NAMES.filter((b) => b.toLowerCase().includes(q));
    return matches.length > 0 ? matches : INDIAN_BANK_NAMES;
  }, [value]);

  return (
    <div ref={wrapperRef} className="relative">
      <div className="relative">
        <input
          id={id}
          type="text"
          required
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          placeholder="e.g. SBI, HDFC Bank, ICICI Bank..."
          className={`fw-input w-full pr-8 ${
            compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Show bank list"
          onClick={() => setOpen((prev) => !prev)}
          className="absolute inset-y-0 right-0 flex items-center px-2.5 text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]"
        >
          <ChevronDown className="h-4 w-4" />
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.12 }}
            className="absolute left-0 z-40 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white p-1.5 shadow-xl dark:border-[#26364D] dark:bg-[#101C2E]"
          >
            {filteredBanks.map((bank) => (
              <button
                key={bank}
                type="button"
                onClick={() => {
                  onChange(bank);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                  bank.toLowerCase() === value.trim().toLowerCase()
                    ? 'bg-[#EEF2F9] font-semibold text-[#0B1F4D] dark:bg-[#16243A] dark:text-[#8AB4FF]'
                    : 'text-[#172033] hover:bg-[#F5F7FC] dark:text-[#F3F6FC] dark:hover:bg-[#16243A]/70'
                }`}
              >
                <span>{bank}</span>
                {bank.toLowerCase() === value.trim().toLowerCase() && (
                  <Check className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#5B91FF]" />
                )}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const CreditCardsView: React.FC<CreditCardsViewProps> = ({
  accounts,
  transactions,
  categories,
  hideBalances,
  dateFormat,
  onGoToAccounts,
  onRefresh,
}) => {
  const creditCards = useMemo(
    () => accounts.filter((a) => a.type === 'CREDIT_CARD'),
    [accounts]
  );
  const fundingAccounts = useMemo(
    () => accounts.filter((a) => a.type !== 'CREDIT_CARD'),
    [accounts]
  );
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.kind === 'EXPENSE'),
    [categories]
  );

  const defaultValid = useMemo(() => getDefaultValidWindow(), []);

  // Show Add Credit Card form cleanly when opening the Credit Cards section
  const [showAdd, setShowAdd] = useState(creditCards.length === 0);
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const bankCardMatches = useMemo(() => getCreditCardTypesForBank(institution), [institution]);
  const [cardVariant, setCardVariant] = useState<string>(bankCardMatches.options[0] ?? '');
  const [cardColor, setCardColor] = useState<string>('#0B1F4D');
  const [cardNetwork, setCardNetwork] = useState<NonNullable<AccountRecord['cardNetwork']>>('Visa');
  const [manualNetworkChosen, setManualNetworkChosen] = useState(false);
  const [accountMask, setAccountMask] = useState('');
  const [creditLimitInr, setCreditLimitInr] = useState('150000');
  const [currentDueInr, setCurrentDueInr] = useState('0');
  const [statementDay, setStatementDay] = useState('15');
  const [dueDay, setDueDay] = useState('5');
  const [validFrom, setValidFrom] = useState(defaultValid.from);
  const [validThru, setValidThru] = useState(defaultValid.thru);
  const [emiDay, setEmiDay] = useState('');
  const [emiAmountInr, setEmiAmountInr] = useState('');
  const [includeInTotals, setIncludeInTotals] = useState(true);

  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({});
  const [flipSoundEnabled, setFlipSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('fw_card_flip_sound');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [pendingFocusCardId, setPendingFocusCardId] = useState<string | null>(null);
  const cardSectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const lastTapMapRef = useRef<Record<string, { time: number; x: number; y: number } | null>>({});
  const lastTouchFlipAtRef = useRef<Record<string, number>>({});
  const audioCtxRef = useRef<AudioContext | null>(null);

  const [activeCardPanel, setActiveCardPanel] = useState<{
    cardId: string;
    mode: 'pay' | 'spend' | 'edit';
  } | null>(null);

  const [payFromId, setPayFromId] = useState(fundingAccounts[0]?.id ?? '');
  const [payAmountInr, setPayAmountInr] = useState('');
  const [payDate, setPayDate] = useState(walletDate);
  const [payMemo, setPayMemo] = useState('Credit card bill payment');

  const [spendAmountInr, setSpendAmountInr] = useState('');
  const [spendMerchant, setSpendMerchant] = useState('');
  const [spendCategoryId, setSpendCategoryId] = useState(expenseCategories[0]?.id ?? '');
  const [spendDate, setSpendDate] = useState(walletDate);

  const [editName, setEditName] = useState('');
  const [editInstitution, setEditInstitution] = useState('');
  const editBankMatches = useMemo(
    () => getCreditCardTypesForBank(editInstitution),
    [editInstitution]
  );
  const [editCardVariant, setEditCardVariant] = useState('');
  const [editCardColor, setEditCardColor] = useState('#0B1F4D');
  const [editValidFrom, setEditValidFrom] = useState('');
  const [editValidThru, setEditValidThru] = useState('');
  const [editLimitInr, setEditLimitInr] = useState('');
  const [editNetwork, setEditNetwork] = useState<NonNullable<AccountRecord['cardNetwork']>>('Visa');
  const [editStatementDay, setEditStatementDay] = useState('15');
  const [editDueDay, setEditDueDay] = useState('5');
  const [editEmiDay, setEditEmiDay] = useState('');
  const [editEmiAmountInr, setEditEmiAmountInr] = useState('');

  const [filterCardId, setFilterCardId] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Sync Card Type dropdown when Issued Bank changes
  useEffect(() => {
    const opts = bankCardMatches.options;
    if (opts.length > 0 && !opts.includes(cardVariant)) {
      const nextVariant = opts[0];
      setCardVariant(nextVariant);
      if (!manualNetworkChosen) {
        setCardNetwork(inferCardNetworkFromVariant(institution, nextVariant));
      }
    }
  }, [bankCardMatches.options, cardVariant, institution, manualNetworkChosen]);

  // Keep Edit Card Type dropdown synced when editing Issued Bank
  useEffect(() => {
    if (activeCardPanel?.mode !== 'edit') return;
    const opts = editBankMatches.options;
    if (opts.length > 0 && !opts.includes(editCardVariant)) {
      setEditCardVariant(opts[0]);
    }
  }, [activeCardPanel?.mode, editBankMatches.options, editCardVariant]);

  useEffect(() => {
    if (!pendingFocusCardId) return;
    const el = cardSectionRefs.current[pendingFocusCardId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      setPendingFocusCardId(null);
    }
  }, [creditCards, pendingFocusCardId]);

  useEffect(() => {
    if (fundingAccounts.length > 0 && !fundingAccounts.some((a) => a.id === payFromId)) {
      setPayFromId(fundingAccounts[0].id);
    } else if (fundingAccounts.length === 0 && payFromId) {
      setPayFromId('');
    }
  }, [fundingAccounts, payFromId]);

  useEffect(() => {
    if (expenseCategories.length > 0 && !expenseCategories.some((c) => c.id === spendCategoryId)) {
      setSpendCategoryId(expenseCategories[0].id);
    }
  }, [expenseCategories, spendCategoryId]);

  useEffect(() => {
    try {
      window.localStorage.setItem('fw_card_flip_sound', String(flipSoundEnabled));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [flipSoundEnabled]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const triggerSubtleHaptic = () => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(14);
      }
    } catch {
      // Ignore unsupported vibration calls
    }
  };

  const playCardFlipSound = (openingBack: boolean) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const now = ctx.currentTime;

      // 1) Soft air-whoosh layer (short filtered noise burst)
      const noiseDuration = 0.065;
      const bufferSize = Math.floor(ctx.sampleRate * noiseDuration);
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i += 1) {
        output[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }
      const noiseSource = ctx.createBufferSource();
      noiseSource.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(openingBack ? 950 : 1200, now);
      filter.frequency.exponentialRampToValueAtTime(openingBack ? 1900 : 1650, now + noiseDuration);
      filter.Q.value = 1.4;

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.001, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.032, now + 0.014);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + noiseDuration);

      noiseSource.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noiseSource.start(now);
      noiseSource.stop(now + noiseDuration);

      // 2) Tactile plastic card snap click
      const osc = ctx.createOscillator();
      const clickGain = ctx.createGain();
      osc.type = 'triangle';
      const startFreq = openingBack ? 460 : 540;
      const endFreq = openingBack ? 175 : 220;
      osc.frequency.setValueAtTime(startFreq, now + 0.012);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.042);

      clickGain.gain.setValueAtTime(0.001, now + 0.012);
      clickGain.gain.exponentialRampToValueAtTime(0.055, now + 0.017);
      clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);

      osc.connect(clickGain);
      clickGain.connect(ctx.destination);
      osc.start(now + 0.012);
      osc.stop(now + 0.05);
    } catch {
      // Ignore Web Audio restrictions if unavailable
    }
  };

  const toggleCardFlip = (cardId: string) => {
    const nextFlipped = !flippedCards[cardId];
    setFlippedCards((prev) => ({
      ...prev,
      [cardId]: !prev[cardId],
    }));
    triggerSubtleHaptic();
    if (flipSoundEnabled) {
      playCardFlipSound(nextFlipped);
    }
  };

  const handleCardDoubleClick = (cardId: string) => {
    const recentTouchFlip = lastTouchFlipAtRef.current[cardId] ?? 0;
    if (Date.now() - recentTouchFlip < 450) {
      return;
    }
    lastTapMapRef.current[cardId] = null;
    toggleCardFlip(cardId);
  };

  const handleCardPointerUp = (cardId: string, e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return;
    const now = Date.now();
    const prev = lastTapMapRef.current[cardId];
    if (
      prev &&
      now - prev.time <= 340 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 32
    ) {
      lastTapMapRef.current[cardId] = null;
      lastTouchFlipAtRef.current[cardId] = now;
      toggleCardFlip(cardId);
    } else {
      lastTapMapRef.current[cardId] = { time: now, x: e.clientX, y: e.clientY };
    }
  };

  const cardTransactions = useMemo(() => {
    const cardIds = new Set(creditCards.map((c) => c.id));
    const needle = searchTerm.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        const involvesCard =
          cardIds.has(tx.accountId) || (tx.toAccountId ? cardIds.has(tx.toAccountId) : false);
        if (!involvesCard) return false;
        if (filterCardId !== 'ALL') {
          if (tx.accountId !== filterCardId && tx.toAccountId !== filterCardId) return false;
        }
        if (needle) {
          const hay = `${tx.merchant} ${tx.description} ${tx.notes}`.toLowerCase();
          if (!hay.includes(needle)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, 40);
  }, [creditCards, transactions, filterCardId, searchTerm]);

  const handleAddCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    if (!name.trim()) {
      setError('Enter a credit card name.');
      return;
    }
    if (!institution.trim()) {
      setError('Enter the issued bank name.');
      return;
    }
    const limitVal = Number(creditLimitInr);
    const dueVal = Math.max(0, Number(currentDueInr) || 0);
    if (!Number.isFinite(limitVal) || limitVal <= 0) {
      setError('Enter a valid credit limit greater than ₹0.');
      return;
    }
    const stmtNum = Number(statementDay);
    const dueNum = Number(dueDay);
    if (!Number.isInteger(stmtNum) || stmtNum < 1 || stmtNum > 28) {
      setError('Bill date must be a day between 1 and 28.');
      return;
    }
    if (!Number.isInteger(dueNum) || dueNum < 1 || dueNum > 28) {
      setError('Last day to pay the bill must be a day between 1 and 28.');
      return;
    }
    const cleanFrom = validFrom.trim() ? normalizeCardMonthYear(validFrom) : undefined;
    const cleanThru = validThru.trim() ? normalizeCardMonthYear(validThru) : undefined;
    if (validFrom.trim() && !cleanFrom) {
      setError('Valid From must use MM/YY format (e.g. 04/24).');
      return;
    }
    if (validThru.trim() && !cleanThru) {
      setError('Valid Thru must use MM/YY format (e.g. 04/29).');
      return;
    }

    setBusy(true);
    try {
      const parsedEmiDay = Number(emiDay);
      const parsedEmiAmt = Number(emiAmountInr);
      const res = await api.createAccount({
        name: name.trim(),
        institution: institution.trim(),
        type: 'CREDIT_CARD',
        accountMask: accountMask.trim() || '0000',
        openingBalanceInr: dueVal > 0 ? -dueVal : 0,
        creditLimitInr: limitVal,
        cardNetwork,
        cardVariant: cardVariant.trim() || undefined,
        cardColor: normalizeCardColor(cardColor) ?? '#0B1F4D',
        validFrom: cleanFrom ?? defaultValid.from,
        validThru: cleanThru ?? defaultValid.thru,
        statementDay: stmtNum,
        dueDay: dueNum,
        emiDay:
          Number.isInteger(parsedEmiDay) && parsedEmiDay >= 1 && parsedEmiDay <= 28
            ? parsedEmiDay
            : undefined,
        emiAmountInr: Number.isFinite(parsedEmiAmt) && parsedEmiAmt > 0 ? parsedEmiAmt : undefined,
        includeInTotals,
      });
      setName('');
      setInstitution('');
      setAccountMask('');
      setCreditLimitInr('150000');
      setCurrentDueInr('0');
      setEmiDay('');
      setEmiAmountInr('');
      setManualNetworkChosen(false);
      setShowAdd(false);
      setPendingFocusCardId(res.account.id);
      setStatusMsg('Credit card inserted! Double-tap the card anytime to view limits & valid dates.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add credit card.');
    } finally {
      setBusy(false);
    }
  };

  const handlePayBill = async (e: React.FormEvent, card: AccountRecord) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setStatusMsg(null);
    const sourceId = payFromId || fundingAccounts[0]?.id;
    if (!sourceId) {
      setError('Add a bank, savings, or UPI account first to pay this credit card bill.');
      return;
    }
    const amt = Number(payAmountInr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a valid payment amount greater than ₹0.');
      return;
    }

    setBusy(true);
    try {
      await api.createTransfer({
        fromAccountId: sourceId,
        toAccountId: card.id,
        amountInr: amt,
        date: payDate,
        description: payMemo.trim() || `${card.name} bill settlement`,
        isCreditCardPayment: true,
      });
      setActiveCardPanel(null);
      setPayAmountInr('');
      setStatusMsg(`Recorded ${formatInrFromPaise(Math.round(amt * 100),hideBalances)} for ${card.name}. No money was sent.`);
      await onRefresh();
      window.scrollTo(0,0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record bill payment.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogSpend = async (e: React.FormEvent, card: AccountRecord) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    const amt = Number(spendAmountInr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a valid expense amount greater than ₹0.');
      return;
    }

    setBusy(true);
    try {
      await api.createTransaction({
        type: 'EXPENSE',
        amountInr: amt,
        date: spendDate,
        accountId: card.id,
        categoryId: spendCategoryId || expenseCategories[0]?.id,
        merchant: spendMerchant.trim() || 'Card Merchant',
        description: spendMerchant.trim() || `${card.name} purchase`,
        paymentMethod: 'Credit Card',
      });
      setActiveCardPanel(null);
      setSpendAmountInr('');
      setSpendMerchant('');
      setStatusMsg(`Added ₹${amt.toLocaleString('en-IN')} charge to ${card.name}.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record card spend.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent, card: AccountRecord) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    const cleanFrom = editValidFrom.trim() ? normalizeCardMonthYear(editValidFrom) : null;
    const cleanThru = editValidThru.trim() ? normalizeCardMonthYear(editValidThru) : null;
    if (editValidFrom.trim() && !cleanFrom) {
      setError('Valid From must use MM/YY format (e.g. 04/24).');
      return;
    }
    if (editValidThru.trim() && !cleanThru) {
      setError('Valid Thru must use MM/YY format (e.g. 04/29).');
      return;
    }

    setBusy(true);
    try {
      const parsedEditEmiDay = editEmiDay.trim() ? Number(editEmiDay) : null;
      const parsedEditEmiAmt = editEmiAmountInr.trim() ? Number(editEmiAmountInr) : null;
      await api.updateAccount(card.id, {
        name: editName.trim() || card.name,
        institution: editInstitution.trim() || card.institution,
        cardVariant: editCardVariant.trim() || null,
        cardColor: normalizeCardColor(editCardColor) ?? null,
        validFrom: cleanFrom,
        validThru: cleanThru,
        creditLimitInr: Number(editLimitInr) || 0,
        cardNetwork: editNetwork,
        statementDay: Number(editStatementDay) || 15,
        dueDay: Number(editDueDay) || 5,
        emiDay:
          parsedEditEmiDay && Number.isInteger(parsedEditEmiDay) && parsedEditEmiDay >= 1 && parsedEditEmiDay <= 28
            ? parsedEditEmiDay
            : null,
        emiAmountInr:
          parsedEditEmiAmt && Number.isFinite(parsedEditEmiAmt) && parsedEditEmiAmt > 0
            ? parsedEditEmiAmt
            : null,
      });
      setActiveCardPanel(null);
      setStatusMsg(`Updated details & billing dates for ${editName.trim() || card.name}.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update credit card.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveCard = async (card: AccountRecord) => {
    setError(null);
    setBusy(true);
    try {
      await api.deleteAccountById(card.id);
      setActiveCardPanel(null);
      setStatusMsg(`${card.name} archived.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to archive credit card.');
    } finally {
      setBusy(false);
    }
  };

  const computeCardMetrics = (card: AccountRecord) => {
    const balPaise = card.currentBalancePaise ?? 0;
    const outstandingPaise = balPaise < 0 ? Math.abs(balPaise) : 0;
    const advanceCreditPaise = balPaise > 0 ? balPaise : 0;
    const limitPaise = card.creditLimitPaise ?? 0;
    const availablePaise = Math.max(0, limitPaise - outstandingPaise + advanceCreditPaise);
    const utilPct =
      limitPaise > 0 ? Math.round((outstandingPaise / limitPaise) * 100) : 0;
    const nextDueIso = getNextDueIsoDate(card.dueDay);
    const gaugeTone: 'emerald' | 'amber' | 'red' =
      utilPct >= 60 ? 'red' : utilPct >= 30 ? 'amber' : 'emerald';
    const utilStatusLabel =
      utilPct >= 60 ? 'High usage' : utilPct >= 30 ? 'Moderate usage' : 'Healthy usage';
    const billing = cardBilling(card, transactions);
    const statementHistory = billing.history.slice(0, 3);
    const nextEmi = card.emiDay ? getNextMonthlyOccurrence(card.emiDay) : null;
    const scheduleAlerts = getCreditCardDueAlerts([card], new Date(), 5);
    const validDates = deriveCardValidDates(card);
    return {
      outstandingPaise,
      limitPaise,
      availablePaise,
      utilPct,
      nextDueIso,
      nextEmi,
      scheduleAlerts,
      gaugeTone,
      utilStatusLabel,
      statementHistory, billing,
      validFrom: validDates.validFrom,
      validThru: validDates.validThru,
    };
  };

  const money = (paise: number) => formatInrFromPaise(paise,hideBalances);
  const openPayment = (card: AccountRecord, billed: number) => {
    setError(null);
    setStatusMsg(null);
    setPayFromId(fundingAccounts[0]?.id ?? '');
    setPayAmountInr(!hideBalances && billed > 0 ? String(billed / 100) : '');
    setPayDate(walletDate());
    setPayMemo(card.name + ' bill settlement');
    setActiveCardPanel({cardId:card.id, mode:'pay'});
  };
  useEffect(() => {
    if (activeCardPanel?.mode !== 'pay') return;
    const timer = window.setTimeout(() => document.getElementById('card-payment')?.scrollIntoView({block:'center'}),220);
    return () => window.clearTimeout(timer);
  }, [activeCardPanel]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-[#172033] dark:text-[#F3F6FC]">
            Credit cards
          </h1>
          <p className="text-sm text-[#64748B] dark:text-[#A4B1C4]">
            Track purchases, billing dates and payments.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              const next = !flipSoundEnabled;
              setFlipSoundEnabled(next);
              triggerSubtleHaptic();
              if (next) {
                playCardFlipSound(false);
              }
            }}
            aria-pressed={flipSoundEnabled}
            title={flipSoundEnabled ? 'Mute card flip sound' : 'Enable card flip sound'}
            className="fw-btn-secondary inline-flex min-h-[40px] shrink-0 items-center gap-1.5 px-3 py-2 text-xs font-medium whitespace-nowrap sm:text-sm"
          >
            {flipSoundEnabled ? (
              <Volume2 className="h-4 w-4 text-[#12805C] dark:text-[#35D399]" />
            ) : (
              <VolumeX className="h-4 w-4 text-[#64748B] dark:text-[#A4B1C4]" />
            )}
            <span>{flipSoundEnabled ? 'Flip Sound On' : 'Flip Sound Off'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((prev) => !prev)}
            className="fw-btn-primary inline-flex min-h-[40px] shrink-0 items-center gap-2 px-4 py-2 text-sm whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            {showAdd ? 'Hide Card Form' : 'Add Credit Card'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-[10px] border border-[#12805C]/30 bg-[#12805C]/10 px-4 py-3 text-sm text-[#12805C] dark:border-[#35D399]/30 dark:bg-[#35D399]/10 dark:text-[#35D399]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{hideBalances ? 'Card updated.' : statusMsg}</span>
        </div>
      )}

      {error && (
        <div className="rounded-[10px] border border-[#DC2626]/30 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#DC2626] dark:border-[#F87171]/30 dark:bg-[#F87171]/10 dark:text-[#F87171]">
          {error}
        </div>
      )}

      {creditCards.length > 0 && !showAdd && (
        <section aria-label="Card balances" className="fw-card overflow-hidden">
          <div className="wallet-summary p-5 text-white">
            <p className="text-sm text-emerald-100">Total outstanding · {creditCards.length} cards</p>
            <p className="mt-1 text-3xl font-semibold">{money(creditCards.reduce((sum,c)=>sum+Math.max(0,-(c.currentBalancePaise ?? c.openingBalancePaise)),0))}</p>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-700">
            {creditCards.map(card=>{
              const {billing,nextDueIso,outstandingPaise} = computeCardMetrics(card);
              return <div key={card.id} className="space-y-3 p-4 sm:p-5">
                <button type="button" className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                  onClick={()=>cardSectionRefs.current[card.id]?.scrollIntoView({block:'start'})}>
                  <span className="font-semibold">{card.name} · ••{card.accountMask.slice(-4)} ›</span>
                  <strong>{money(outstandingPaise)}</strong>
                </button>
                <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                  <div><p className="text-xs text-slate-500 dark:text-slate-300">Estimated billed</p><strong>{card.statementDay ? money(billing.billed) : 'Set bill date'}</strong></div>
                  <div><p className="text-xs text-slate-500 dark:text-slate-300">Unbilled</p><strong>{card.statementDay ? money(billing.unbilled) : '—'}</strong></div>
                  <div className="col-span-2 sm:col-span-1"><p className="text-xs text-slate-500 dark:text-slate-300">Next payment date</p><strong>{nextDueIso ? formatShortDate(nextDueIso,dateFormat) : 'Not configured'}</strong></div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button className="fw-btn-secondary min-h-10 px-3 text-sm" onClick={()=>cardSectionRefs.current[card.id]?.scrollIntoView({block:'start'})}>Card details</button>
                  <button className="fw-btn-primary min-h-10 px-3 text-sm" onClick={()=>openPayment(card,card.statementDay ? billing.billed : 0)}>Record payment</button>
                </div>
                {card.statementDay && billing.history.length > 0 && <details>
                  <summary className="cursor-pointer py-2 text-sm font-medium">Billing history</summary>
                  {billing.history.map(cycle=><div key={cycle.cycleKey} className="flex flex-wrap justify-between gap-2 border-t border-slate-400/25 py-2 text-sm">
                    <span>{cycle.cycleTitle} · {cycle.status}<small className="block">{cycle.rangeLabel}</small></span>
                    <span className="text-right">{money(cycle.netBilledPaise)} remaining<small className="block">{money(cycle.chargesPaise)} charged</small></span>
                  </div>)}
                </details>}
              </div>;
            })}
          </div>
          <p className="px-4 pb-4 text-xs text-slate-500 dark:text-slate-300">Estimates apply payments and refunds to the oldest debt first. Opening debt counts as billed. Check the issuer’s statement for the exact amount due.</p>
        </section>
      )}
      {/* Add Credit Card Form — Clean Structured Row Order */}
      <AnimatePresence>
        {showAdd && (
          <motion.form
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            onSubmit={handleAddCard}
            className="fw-card p-5 sm:p-6"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
                  Add Credit Card
                </h2>
                <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                  Enter card name and issuing bank to unlock bank-specific credit card options.
                </p>
              </div>
              <span
                className="inline-flex items-center gap-2 text-xs text-[#64748B] dark:text-[#A4B1C4]"
              >
                <span
                  className="h-3.5 w-3.5 rounded-sm border border-black/15 dark:border-white/25"
                  style={{ backgroundColor: cardColor }}
                />
                Card shade preview
              </span>
            </div>

            <div className="space-y-4">
              {/* Row 1: Credit Card Name + Issued Bank Name */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="cc-name"
                    className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                  >
                    Credit Card Name
                  </label>
                  <input
                    id="cc-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. My Primary SBI Card"
                    className="fw-input w-full px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cc-bank"
                    className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                  >
                    Issued Bank Name
                  </label>
                  <BankNameInput
                    id="cc-bank"
                    value={institution}
                    onChange={(nextBank) => setInstitution(nextBank)}
                  />
                </div>
              </div>

              {/* Row 2: Type of Credit Card (filtered by Issued Bank) + Color of Credit Card + Card Network */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label
                    htmlFor="cc-variant"
                    className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                  >
                    Type of Credit Card
                  </label>
                  <select
                    id="cc-variant"
                    value={cardVariant}
                    onChange={(e) => {
                      const nextVar = e.target.value;
                      setCardVariant(nextVar);
                      if (!manualNetworkChosen) {
                        setCardNetwork(inferCardNetworkFromVariant(institution, nextVar));
                      }
                    }}
                    className="fw-input w-full px-3 py-2 text-sm"
                  >
                    {bankCardMatches.options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                    {bankCardMatches.matchedBank
                      ? `Showing ${bankCardMatches.matchedBank} card types (${bankCardMatches.options.length - 1} variants)`
                      : 'Select or type a bank (e.g. SBI, HDFC, ICICI, Axis) for bank-specific cards'}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="cc-color"
                    className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                  >
                    Color of Credit Card
                  </label>
                  <CardColorPicker
                    id="cc-color"
                    value={cardColor}
                    onChange={setCardColor}
                  />
                  <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                    Tap field to open full card color palette
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="cc-network"
                    className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                  >
                    Card Network
                  </label>
                  <select
                    id="cc-network"
                    value={cardNetwork}
                    onChange={(e) => {
                      setManualNetworkChosen(true);
                      setCardNetwork(e.target.value as NonNullable<AccountRecord['cardNetwork']>);
                    }}
                    className="fw-input w-full px-3 py-2 text-sm"
                  >
                    {NETWORKS.map((net) => (
                      <option key={net} value={net}>
                        {net}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 3: Bill Date + Last Day to Pay the Bill + Valid Dates */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label
                    htmlFor="cc-stmt-day"
                    className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                  >
                    Bill Date (Day 1–28)
                  </label>
                  <input
                    id="cc-stmt-day"
                    type="number"
                    min="1"
                    max="28"
                    required
                    value={statementDay}
                    onChange={(e) => setStatementDay(e.target.value)}
                    className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cc-due-day"
                    className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                  >
                    Last Day to Pay the Bill (1–28)
                  </label>
                  <input
                    id="cc-due-day"
                    type="number"
                    min="1"
                    max="28"
                    required
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                    className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cc-valid-from"
                    className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                  >
                    Valid From (MM/YY)
                  </label>
                  <input
                    id="cc-valid-from"
                    type="text"
                    maxLength={5}
                    value={validFrom}
                    onChange={(e) => setValidFrom(sanitizeMonthYearTyping(e.target.value))}
                    placeholder="04/24"
                    className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cc-valid-thru"
                    className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                  >
                    Valid Thru (MM/YY)
                  </label>
                  <input
                    id="cc-valid-thru"
                    type="text"
                    maxLength={5}
                    value={validThru}
                    onChange={(e) => setValidThru(sanitizeMonthYearTyping(e.target.value))}
                    placeholder="04/29"
                    className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Row 4: Credit Limit, Outstanding Amount, Last 4 Digits, Optional EMI */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label
                    htmlFor="cc-limit"
                    className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                  >
                    Credit Limit (INR ₹)
                  </label>
                  <input
                    id="cc-limit"
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={creditLimitInr}
                    onChange={(e) => setCreditLimitInr(e.target.value)}
                    placeholder="150000"
                    className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cc-due"
                    className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                  >
                    Outstanding Amount (INR ₹)
                  </label>
                  <input
                    id="cc-due"
                    type="number"
                    min="0"
                    step="0.01"
                    value={currentDueInr}
                    onChange={(e) => setCurrentDueInr(e.target.value)}
                    placeholder="0"
                    className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cc-mask"
                    className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                  >
                    Last 4 Digits
                  </label>
                  <input
                    id="cc-mask"
                    type="text"
                    maxLength={4}
                    value={accountMask}
                    onChange={(e) => setAccountMask(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="4821"
                    className="fw-input font-mono-num w-full px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="cc-emi-day"
                      className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                    >
                      EMI Date
                    </label>
                    <input
                      id="cc-emi-day"
                      type="number"
                      min="1"
                      max="28"
                      value={emiDay}
                      onChange={(e) => setEmiDay(e.target.value)}
                      placeholder="Opt."
                      className="fw-input font-mono-num w-full px-2.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="cc-emi-amt"
                      className="mb-1 block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
                    >
                      EMI (₹)
                    </label>
                    <input
                      id="cc-emi-amt"
                      type="number"
                      min="0"
                      step="1"
                      value={emiAmountInr}
                      onChange={(e) => setEmiAmountInr(e.target.value)}
                      placeholder="Opt."
                      className="fw-input font-mono-num w-full px-2.5 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#E2E8F0] pt-4 dark:border-[#26364D]">
              <label className="inline-flex items-center gap-2 text-sm text-[#172033] dark:text-[#F3F6FC]">
                <input
                  type="checkbox"
                  checked={includeInTotals}
                  onChange={(e) => setIncludeInTotals(e.target.checked)}
                  className="h-4 w-4 accent-[#0B1F4D] dark:accent-[#8AB4FF]"
                />
                Include outstanding dues in Net Worth totals
              </label>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="fw-btn-secondary px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="fw-btn-primary px-5 py-2 text-sm disabled:opacity-50"
                >
                  {busy ? 'Inserting Card...' : 'Insert Credit Card'}
                </button>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Individual Credit Cards Rendered One by One */}
      {creditCards.length === 0 ? (
        <div className="fw-card p-10 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF2F9] text-[#0B1F4D] dark:bg-[#16243A] dark:text-[#8AB4FF]">
            <CreditCard className="h-6 w-6" />
          </div>
          <h2 className="font-display text-lg font-semibold text-[#172033] dark:text-[#F3F6FC]">
            No credit cards added yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#64748B] dark:text-[#A4B1C4]">
            Fill out the form above to insert your realistic credit card with bill reminders and double-tap protection.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {creditCards.map((card, cardIndex) => {
            const metrics = computeCardMetrics(card);
            const visual = buildCardVisualStyle(card.cardColor, cardIndex);
            const isCardFlipped = Boolean(flippedCards[card.id]);
            const panelMode =
              activeCardPanel?.cardId === card.id ? activeCardPanel.mode : null;

            return (
              <section
                key={card.id}
                ref={(el) => {
                  cardSectionRefs.current[card.id] = el as HTMLDivElement | null;
                }}
                aria-label={`${card.name} credit card`}
                className="fw-card scroll-mt-20 p-4 sm:p-6"
              >
                <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
                  {/* Left Column: Standalone Realistic 3D Physical Card */}
                  <div className="flex flex-col justify-between lg:col-span-5">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                          Card {String(cardIndex + 1).padStart(2, '0')} · {card.institution}
                        </div>
                        <p className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                          {isCardFlipped
                            ? 'Double-tap card to return to front face'
                            : 'Double-tap card to view Available Limit, Outstanding & Valid Dates'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleCardFlip(card.id)}
                        title={
                          isCardFlipped
                            ? 'Show card front'
                            : 'Flip card to view limits & valid dates'
                        }
                        aria-pressed={isCardFlipped}
                        className="fw-btn-secondary inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap"
                      >
                        <RotateCw
                          className={`h-3.5 w-3.5 transition-transform duration-300 ${
                            isCardFlipped ? 'rotate-180' : ''
                          }`}
                        />
                        {isCardFlipped ? 'Front' : 'Flip'}
                      </button>
                    </div>

                    {/* Interactive 3D Flippable Card (ISO/IEC 7810 ID-1 1.586:1 physical ratio) */}
                    <div className="perspective-1200 relative mx-auto aspect-[1.586/1] w-full max-w-[292px] select-none sm:max-w-[390px]">
                      <div
                        onDoubleClick={() => handleCardDoubleClick(card.id)}
                        onPointerUp={(e) => handleCardPointerUp(card.id, e)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleCardFlip(card.id);
                          }
                        }}
                        role="button"
                        tabIndex={0}
                        aria-label={`${card.name} credit card. Double-tap to flip between card front and protected balance details.`}
                        className="group relative h-full w-full cursor-pointer rounded-[13px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] sm:rounded-[15px]"
                      >
                        <motion.div
                          initial={false}
                          animate={{ rotateY: isCardFlipped ? 180 : 0 }}
                          transition={{ duration: 0.58, ease: [0.16, 1, 0.3, 1] }}
                          className="preserve-3d relative h-full w-full"
                        >
                          {/* REALISTIC CARD FRONT (No Available Limit, No Outstanding, No Valid Dates, No CVV) */}
                          <div
                            style={{
                              background: visual.gradientBg,
                              backfaceVisibility: 'hidden',
                              WebkitBackfaceVisibility: 'hidden',
                              pointerEvents: isCardFlipped ? 'none' : 'auto',
                            }}
                            className={`backface-hidden absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[13px] border p-3.5 shadow-[0_14px_30px_-10px_rgba(7,15,30,0.45),inset_0_1px_0_rgba(255,255,255,0.22)] transition-all duration-300 sm:rounded-[15px] sm:p-5 ${visual.surfaceBorder} ${visual.primaryText}`}
                          >
                            {/* Metallic Foil, Specular Sheen & Contactless Waves Overlay */}
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_14%,rgba(255,255,255,0.22),transparent_48%)]"
                            />
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 bg-[linear-gradient(125deg,transparent_25%,rgba(255,255,255,0.09)_46%,transparent_68%)]"
                            />
                            <ContactlessWavesOverlay lightSurface={visual.isLightSurface} />
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute -right-10 -bottom-10 h-32 w-32 rounded-full border border-white/10 sm:-right-12 sm:-bottom-12 sm:h-44 sm:w-44"
                            />

                            {/* Card Top: Bank Name + Card Name / Type + Network */}
                            <div className="relative flex items-start justify-between gap-2.5 sm:gap-3">
                              <div className="min-w-0">
                                <div
                                  className={`truncate text-[9px] font-semibold uppercase tracking-[0.14em] sm:text-[11px] ${visual.mutedText}`}
                                >
                                  {card.institution}
                                </div>
                                <div className="font-display mt-0.5 truncate text-sm font-bold leading-tight tracking-tight sm:text-lg">
                                  {card.name}
                                </div>
                                {card.cardVariant && (
                                  <div className={`truncate text-[10px] font-medium sm:text-xs ${visual.mutedText}`}>
                                    {card.cardVariant}
                                  </div>
                                )}
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                                <NetworkBadge
                                  network={card.cardNetwork}
                                  lightSurface={visual.isLightSurface}
                                />
                              </div>
                            </div>

                            {/* Card Center: Realistic Gold EMV Chip + Contactless Waves + Masked Number */}
                            <div className="relative space-y-2 sm:space-y-3">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2 sm:gap-2.5">
                                  <GoldEmvChip chipId={card.id} />
                                  <ContactlessSymbol
                                    className={`h-4 w-4 opacity-85 sm:h-[19px] sm:w-[19px] ${visual.primaryText}`}
                                  />
                                </div>
                                <span
                                  className={`font-mono-num text-[9px] font-medium uppercase tracking-wider sm:text-[11px] ${visual.mutedText}`}
                                >
                                  {card.cardNetwork ?? 'Card'}
                                </span>
                              </div>

                              <div className="font-mono-num text-[13px] font-semibold tracking-[0.12em] whitespace-nowrap sm:text-[17px] sm:tracking-[0.18em]">
                                •••• &nbsp;•••• &nbsp;•••• &nbsp;{card.accountMask || '0000'}
                              </div>
                            </div>

                            {/* Card Footer: Cardholder & Double-Tap Prompt ONLY */}
                            <div
                              className={`relative flex items-center justify-between gap-2 border-t pt-1.5 sm:pt-2.5 ${visual.dividerClass}`}
                            >
                              <span
                                className={`truncate text-[10px] font-medium uppercase tracking-wider sm:text-xs ${visual.mutedText}`}
                              >
                                {card.name}
                              </span>
                              <span
                                className={`inline-flex shrink-0 items-center gap-1 text-[9px] font-medium sm:text-[11px] ${visual.mutedText}`}
                              >
                                <Lock className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
                                <span className="sm:hidden">Double-tap</span>
                                <span className="hidden sm:inline">Double-tap for limits &amp; dates</span>
                              </span>
                            </div>
                          </div>

                          {/* REALISTIC CARD BACK: Protected Details (Available Limit, Outstanding, Valid Dates — NO CVV) */}
                          <div
                            style={{
                              background: visual.gradientBg,
                              transform: 'rotateY(180deg)',
                              backfaceVisibility: 'hidden',
                              WebkitBackfaceVisibility: 'hidden',
                              pointerEvents: isCardFlipped ? 'auto' : 'none',
                            }}
                            className={`backface-hidden absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[13px] border shadow-[0_14px_30px_-10px_rgba(7,15,30,0.45),inset_0_1px_0_rgba(255,255,255,0.22)] transition-all duration-300 sm:rounded-[15px] ${visual.surfaceBorder} ${visual.primaryText}`}
                          >
                            {/* Realistic Magnetic Stripe */}
                            <div className="mt-2 flex h-5 w-full shrink-0 items-center justify-between bg-[#060B14]/88 px-3 text-white sm:mt-2.5 sm:h-7 sm:px-4">
                              <span className="font-mono-num truncate text-[8px] tracking-wider text-white/75 sm:text-[10px]">
                                {card.institution} · •••• {card.accountMask || '0000'}
                              </span>
                              <span className="shrink-0 text-[8px] text-white/70 sm:text-[10px]">
                                CVV Protected (Hidden)
                              </span>
                            </div>

                            {isCardFlipped ? (
                              <div className="no-scrollbar flex min-h-0 flex-1 flex-col justify-between overflow-y-auto px-3 py-1.5 sm:px-5 sm:py-2">
                                <div
                                  className={`grid grid-cols-2 gap-x-2 gap-y-1 rounded-lg border px-2.5 py-1.5 sm:gap-2.5 sm:rounded-xl sm:p-2.5 ${visual.panelBg}`}
                                >
                                  <div>
                                    <div
                                      className={`text-[8px] uppercase tracking-wider sm:text-[10px] ${visual.mutedText}`}
                                    >
                                      Available Limit
                                    </div>
                                    <div className="font-mono-num text-[11px] font-bold leading-tight text-[#35D399] sm:text-sm">
                                      {formatInrFromPaise(metrics.availablePaise, hideBalances)}
                                    </div>
                                  </div>
                                  <div className="text-right">
                                    <div
                                      className={`text-[8px] uppercase tracking-wider sm:text-[10px] ${visual.mutedText}`}
                                    >
                                      Outstanding Amount
                                    </div>
                                    <div
                                      className={`font-mono-num text-[11px] font-bold leading-tight sm:text-sm ${
                                        metrics.outstandingPaise > 0
                                          ? 'text-[#FCA5A5]'
                                          : visual.primaryText
                                      }`}
                                    >
                                      {formatInrFromPaise(metrics.outstandingPaise, hideBalances)}
                                    </div>
                                  </div>
                                  <div>
                                    <div
                                      className={`text-[8px] uppercase tracking-wider sm:text-[10px] ${visual.mutedText}`}
                                    >
                                      Valid From
                                    </div>
                                    <div className="font-mono-num text-[10px] font-semibold sm:text-xs">
                                      {metrics.validFrom}
                                    </div>
                                  </div>
                                  <div className="text-right">
                                    <div
                                      className={`text-[8px] uppercase tracking-wider sm:text-[10px] ${visual.mutedText}`}
                                    >
                                      Valid Thru
                                    </div>
                                    <div className="font-mono-num text-[10px] font-semibold sm:text-xs">
                                      {metrics.validThru}
                                    </div>
                                  </div>
                                </div>

                                {/* Compact Statement History */}
                                <div className="mt-1 flex min-h-0 flex-1 flex-col sm:mt-1.5">
                                  <div className="mb-0.5 flex items-center justify-between text-[8px] uppercase tracking-wider sm:mb-1 sm:text-[10px]">
                                    <span className={`font-semibold ${visual.mutedText}`}>
                                      Recent Statements
                                    </span>
                                    <span className={`font-mono-num ${visual.mutedText}`}>
                                      Limit{' '}
                                      {metrics.limitPaise > 0
                                        ? formatInrFromPaise(metrics.limitPaise, hideBalances)
                                        : '—'}
                                    </span>
                                  </div>

                                  {metrics.statementHistory.length === 0 ? (
                                    <div
                                      className={`rounded-md border px-2 py-1 text-[9px] sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-[11px] ${visual.panelBg} ${visual.mutedText}`}
                                    >
                                      Bill {card.statementDay ? ordinalDay(card.statementDay) : '15th'} · Last day to pay {card.dueDay ? ordinalDay(card.dueDay) : '5th'}
                                    </div>
                                  ) : (
                                    <div
                                      onClick={(e) => e.stopPropagation()}
                                      className={`no-scrollbar max-h-[44px] divide-y divide-white/10 overflow-y-auto rounded-md border sm:max-h-[70px] sm:rounded-lg ${visual.panelBg}`}
                                    >
                                      {metrics.statementHistory.map((cycle) => (
                                        <div
                                          key={cycle.cycleKey}
                                          className="flex items-center justify-between gap-2 px-2 py-0.5 text-[9px] sm:px-2.5 sm:py-1 sm:text-[11px]"
                                        >
                                          <span className="truncate font-medium">
                                            {cycle.cycleTitle} · {cycle.status}
                                          </span>
                                          <span className="font-mono-num shrink-0 font-semibold">
                                            {formatInrFromPaise(cycle.chargesPaise, hideBalances)}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-1 items-center justify-center px-4 text-xs opacity-60">
                                Double-tap card to reveal details
                              </div>
                            )}

                            {/* Back Footer */}
                            <div
                              className={`flex shrink-0 items-center justify-between border-t px-3 py-1 text-[8px] sm:px-5 sm:py-2 sm:text-[10px] ${visual.dividerClass} ${visual.mutedText}`}
                            >
                              <span className="truncate">
                                Bill {card.statementDay ? ordinalDay(card.statementDay) : '15th'} · Last pay day {card.dueDay ? ordinalDay(card.dueDay) : '5th'}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleCardFlip(card.id);
                                }}
                                className={`inline-flex shrink-0 items-center gap-1 font-medium ${visual.primaryText}`}
                              >
                                <RotateCw className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
                                Flip front
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Individual Card Telemetry & Actions */}
                  <div className="flex flex-col justify-between lg:col-span-7">
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-3.5 w-3.5 shrink-0 rounded-sm border border-black/15 dark:border-white/25"
                              style={{ backgroundColor: visual.baseHex }}
                            />
                            <h2 className="font-display truncate text-lg font-semibold text-[#172033] dark:text-[#F3F6FC]">
                              {card.name}
                            </h2>
                          </div>
                          <div className="mt-0.5 text-xs text-[#64748B] dark:text-[#A4B1C4]">
                            {card.institution}
                            {card.cardVariant ? ` · ${card.cardVariant}` : ''} ·{' '}
                            {card.cardNetwork ?? 'Credit Card'} · ••{card.accountMask}
                          </div>

                          {isCardFlipped ? (
                            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
                              <div>
                                <div className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                                  Outstanding Amount
                                </div>
                                <div
                                  className={`mt-0.5 text-base font-bold sm:text-lg ${
                                    metrics.outstandingPaise > 0
                                      ? 'fw-text-expense'
                                      : 'fw-text-income'
                                  }`}
                                >
                                  <AnimatedInr
                                    paise={metrics.outstandingPaise}
                                    hideBalances={hideBalances}
                                  />
                                </div>
                              </div>
                              <div>
                                <div className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                                  Available Limit
                                </div>
                                <div className="fw-text-income mt-0.5 text-base font-bold sm:text-lg">
                                  <AnimatedInr
                                    paise={metrics.availablePaise}
                                    hideBalances={hideBalances}
                                  />
                                </div>
                              </div>
                              <div>
                                <div className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                                  Total Limit
                                </div>
                                <div className="mt-0.5 text-base font-bold text-[#172033] sm:text-lg dark:text-[#F3F6FC]">
                                  {metrics.limitPaise > 0 ? (
                                    <AnimatedInr
                                      paise={metrics.limitPaise}
                                      hideBalances={hideBalances}
                                    />
                                  ) : (
                                    <span className="font-mono-num text-sm text-[#64748B] dark:text-[#A4B1C4]">
                                      Not set
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div>
                                <div className="text-xs text-[#64748B] dark:text-[#A4B1C4]">
                                  Valid Dates
                                </div>
                                <div className="font-mono-num mt-0.5 text-sm font-semibold text-[#172033] dark:text-[#F3F6FC]">
                                  {metrics.validFrom} – {metrics.validThru}
                                </div>
                                <div className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                                  CVV hidden
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F5F7FC] px-4 py-3 text-xs dark:border-[#26364D] dark:bg-[#08111F]">
                              <div className="flex items-center gap-2.5 text-[#172033] dark:text-[#F3F6FC]">
                                <Lock className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#5B91FF]" />
                                <span>
                                  <strong>Available Limit</strong>,{' '}
                                  <strong>Outstanding Amount</strong>, and{' '}
                                  <strong>Valid Dates</strong> are hidden until you double-tap this card.
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => toggleCardFlip(card.id)}
                                className="fw-btn-secondary shrink-0 px-3 py-1.5 text-xs whitespace-nowrap"
                              >
                                Flip Card
                              </button>
                            </div>
                          )}
                        </div>

                        <RadialGauge
                          value={metrics.utilPct}
                          label="% used"
                          size={84}
                          tone={metrics.gaugeTone}
                        />
                      </div>

                      {/* Utilization Bar */}
                      <div className="mt-5">
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <span className="text-[#64748B] dark:text-[#A4B1C4]">
                            Utilization:{' '}
                            <AnimatedPercent
                              value={metrics.utilPct}
                              className="font-medium text-[#172033] dark:text-[#F3F6FC]"
                            />{' '}
                            · {metrics.utilStatusLabel}
                          </span>
                          <span className="text-[#64748B] dark:text-[#A4B1C4]">
                            Recommended cap: 30%
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#EEF2F9] dark:bg-[#16243A]">
                          <motion.div
                            key={`${card.id}-${metrics.utilPct}`}
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: 1 }}
                            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                            style={{
                              width: `${Math.min(100, metrics.utilPct)}%`,
                              transformOrigin: 'left',
                            }}
                            className={`h-full rounded-full ${
                              metrics.utilPct >= 60
                                ? 'bg-[#DC2626] dark:bg-[#F87171]'
                                : metrics.utilPct >= 30
                                  ? 'bg-[#D97706] dark:bg-[#FBBF24]'
                                  : 'bg-[#12805C] dark:bg-[#35D399]'
                            }`}
                          />
                        </div>
                      </div>

                      {/* Schedule & Notification Status */}
                      <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#64748B] dark:text-[#A4B1C4]">
                        {card.statementDay && (
                          <span>Bill Date: {ordinalDay(card.statementDay)}</span>
                        )}
                        {card.statementDay && card.dueDay && (
                          <span aria-hidden="true">·</span>
                        )}
                        {card.dueDay && (
                          <span>
                            Last Day to Pay: {ordinalDay(card.dueDay)}
                            {metrics.nextDueIso
                              ? ` (Next ${formatShortDate(metrics.nextDueIso, dateFormat)})`
                              : ''}
                          </span>
                        )}
                        {card.emiDay && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              EMI Date: {ordinalDay(card.emiDay)}
                              {card.emiAmountPaise
                                ? ` (${formatInrFromPaise(card.emiAmountPaise, hideBalances)})`
                                : ''}
                              {metrics.nextEmi
                                ? ` · Next ${formatShortDate(metrics.nextEmi.isoDate, dateFormat)}`
                                : ''}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>
                          {card.includeInTotals
                            ? 'Included in Net Worth'
                            : 'Excluded from Net Worth'}
                        </span>
                      </div>

                      {metrics.scheduleAlerts.length > 0 && (
                        <div className="mt-3 rounded-[10px] border border-[#D97706]/30 bg-[#D97706]/8 px-3 py-2 text-xs text-[#92400E] dark:border-[#FBBF24]/30 dark:bg-[#FBBF24]/10 dark:text-[#FDE68A]">
                          <span className="font-semibold">App Notification Alert: </span>
                          {metrics.scheduleAlerts.map((al) => al.message).join(' · ')}
                        </div>
                      )}
                    </div>

                    {/* Per-Card Actions & Inline Panels */}
                    <div>
                      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#E2E8F0] pt-4 text-xs dark:border-[#26364D]">
                        <button
                          type="button"
                          onClick={() => {
                            if (panelMode === 'pay') {
                              setActiveCardPanel(null);
                            } else {
                              openPayment(card,card.statementDay ? metrics.billing.billed : 0);
                            }
                          }}
                          className="fw-btn-primary inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 whitespace-nowrap"
                        >
                          <ReceiptIndianRupee className="h-3.5 w-3.5" /> Record payment
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (panelMode === 'spend') {
                              setActiveCardPanel(null);
                            } else {
                              setSpendCategoryId(expenseCategories[0]?.id ?? '');
                              setActiveCardPanel({ cardId: card.id, mode: 'spend' });
                            }
                          }}
                          className="fw-btn-secondary inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 whitespace-nowrap"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" /> Log Spend
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (panelMode === 'edit') {
                              setActiveCardPanel(null);
                            } else {
                              setEditName(card.name);
                              setEditInstitution(card.institution);
                              setEditCardVariant(
                                card.cardVariant ??
                                  getCreditCardTypesForBank(card.institution).options[0] ??
                                  ''
                              );
                              setEditCardColor(normalizeCardColor(card.cardColor) ?? '#0B1F4D');
                              setEditValidFrom(metrics.validFrom);
                              setEditValidThru(metrics.validThru);
                              setEditLimitInr(
                                card.creditLimitPaise ? String(card.creditLimitPaise / 100) : ''
                              );
                              setEditNetwork(card.cardNetwork ?? 'Visa');
                              setEditStatementDay(String(card.statementDay ?? 15));
                              setEditDueDay(String(card.dueDay ?? 5));
                              setEditEmiDay(card.emiDay ? String(card.emiDay) : '');
                              setEditEmiAmountInr(
                                card.emiAmountPaise ? String(card.emiAmountPaise / 100) : ''
                              );
                              setActiveCardPanel({ cardId: card.id, mode: 'edit' });
                            }
                          }}
                          className="inline-flex shrink-0 items-center gap-1 text-[#64748B] hover:text-[#172033] whitespace-nowrap dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]"
                        >
                          <Pencil className="h-3.5 w-3.5" /> Edit Card &amp; Dates
                        </button>

                        <button
                          type="button"
                          onClick={() => handleArchiveCard(card)}
                          className="ml-auto inline-flex shrink-0 items-center gap-1 text-[#64748B] hover:text-[#DC2626] whitespace-nowrap dark:text-[#A4B1C4] dark:hover:text-[#F87171]"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Archive
                        </button>
                      </div>

                      <AnimatePresence mode="wait">
                        {panelMode === 'pay' && (
                          <motion.form
                            key={`panel-pay-${card.id}`}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 6 }}
                            transition={{ duration: 0.16 }}
                            onSubmit={(e) => handlePayBill(e, card)}
                            id="card-payment"
                            className="mt-4 space-y-3 border-t border-[#E2E8F0] pt-4 dark:border-[#26364D]"
                          >
                            <p className="text-sm">Record a payment already made to {card.name}. This will not send money.</p>
                            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                            {fundingAccounts.length === 0 ? (
                              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B] dark:text-[#A4B1C4]">
                                <span>Add a bank, savings, or UPI account to pay this bill.</span>
                                <button
                                  type="button"
                                  onClick={onGoToAccounts}
                                  className="fw-btn-primary px-3 py-1.5"
                                >
                                  Add Bank Account
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                  <div>
                                    <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                      Pay From
                                    </label>
                                    <select
                                      aria-label="Payment account"
                                      value={payFromId || fundingAccounts[0]?.id}
                                      onChange={(e) => setPayFromId(e.target.value)}
                                      className="fw-input w-full px-2.5 py-1.5 text-xs"
                                    >
                                      {fundingAccounts.map((a) => (
                                        <option key={a.id} value={a.id}>
                                          {a.name} (
                                          {formatInrFromPaise(a.currentBalancePaise ?? 0, hideBalances)})
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                      Amount (₹)
                                    </label>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0.01"
                                      required
                                      aria-label="Payment amount"
                                      value={payAmountInr}
                                      onChange={(e) => setPayAmountInr(e.target.value)}
                                      placeholder="5000"
                                      className="fw-input font-mono-num w-full px-2.5 py-1.5 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                      Payment Date
                                    </label>
                                    <input
                                      type="date"
                                      required
                                      aria-label="Payment date"
                                      max={walletDate()}
                                      value={payDate}
                                      onChange={(e) => setPayDate(e.target.value)}
                                      className="fw-input w-full px-2.5 py-1.5 text-xs"
                                    />
                                  </div>
                                </div>
                                {!hideBalances && <div className="flex flex-wrap gap-2">
                                  {card.statementDay && metrics.billing.billed > 0 && <button type="button" className="fw-btn-secondary min-h-10 px-3 text-xs"
                                    onClick={()=>setPayAmountInr(String(metrics.billing.billed/100))}>Billed {money(metrics.billing.billed)}</button>}
                                  {metrics.outstandingPaise > 0 && <button type="button" className="fw-btn-secondary min-h-10 px-3 text-xs"
                                    onClick={()=>setPayAmountInr(String(metrics.outstandingPaise/100))}>Full balance {money(metrics.outstandingPaise)}</button>}
                                </div>}
                                {Number(payAmountInr)>0 && <p className="rounded-xl bg-emerald-500/10 p-3 text-sm" role="status">
                                  {(card.currentBalancePaise ?? card.openingBalancePaise) + Math.round(Number(payAmountInr)*100) > 0 ? 'Credit after payment' : 'Remaining outstanding'}
                                  {' · '}{money(Math.abs((card.currentBalancePaise ?? card.openingBalancePaise) + Math.round(Number(payAmountInr)*100)))}
                                </p>}
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setActiveCardPanel(null)}
                                    className="fw-btn-secondary px-3 py-1.5 text-xs"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={busy}
                                    className="fw-btn-primary px-3.5 py-1.5 text-xs disabled:opacity-50"
                                  >
                                    Save payment
                                  </button>
                                </div>
                              </>
                            )}
                          </motion.form>
                        )}

                        {panelMode === 'spend' && (
                          <motion.form
                            key={`panel-spend-${card.id}`}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 6 }}
                            transition={{ duration: 0.16 }}
                            onSubmit={(e) => handleLogSpend(e, card)}
                            className="mt-4 space-y-3 border-t border-[#E2E8F0] pt-4 dark:border-[#26364D]"
                          >
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  Amount (₹)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="1"
                                  required
                                  value={spendAmountInr}
                                  onChange={(e) => setSpendAmountInr(e.target.value)}
                                  placeholder="1250"
                                  className="fw-input font-mono-num w-full px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  Merchant
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={spendMerchant}
                                  onChange={(e) => setSpendMerchant(e.target.value)}
                                  placeholder="Amazon India, Swiggy..."
                                  className="fw-input w-full px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  Category
                                </label>
                                <select
                                  value={spendCategoryId || expenseCategories[0]?.id}
                                  onChange={(e) => setSpendCategoryId(e.target.value)}
                                  className="fw-input w-full px-2.5 py-1.5 text-xs"
                                >
                                  {expenseCategories.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  Date
                                </label>
                                <input
                                  type="date"
                                  required
                                  value={spendDate}
                                  onChange={(e) => setSpendDate(e.target.value)}
                                  className="fw-input w-full px-2.5 py-1.5 text-xs"
                                />
                              </div>
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setActiveCardPanel(null)}
                                className="fw-btn-secondary px-3 py-1.5 text-xs"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={busy}
                                className="fw-btn-primary px-3.5 py-1.5 text-xs disabled:opacity-50"
                              >
                                Record Card Charge
                              </button>
                            </div>
                          </motion.form>
                        )}

                        {panelMode === 'edit' && (
                          <motion.form
                            key={`panel-edit-${card.id}`}
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 6 }}
                            transition={{ duration: 0.16 }}
                            onSubmit={(e) => handleSaveEdit(e, card)}
                            className="mt-4 space-y-3 border-t border-[#E2E8F0] pt-4 dark:border-[#26364D]"
                          >
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  Credit Card Name
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  className="fw-input w-full px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  Issued Bank Name
                                </label>
                                <BankNameInput
                                  compact
                                  value={editInstitution}
                                  onChange={(nextBank) => setEditInstitution(nextBank)}
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  Type of Credit Card
                                </label>
                                <select
                                  value={editCardVariant}
                                  onChange={(e) => setEditCardVariant(e.target.value)}
                                  className="fw-input w-full px-2.5 py-1.5 text-xs"
                                >
                                  {editBankMatches.options.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  Color of Credit Card
                                </label>
                                <CardColorPicker
                                  compact
                                  value={editCardColor}
                                  onChange={setEditCardColor}
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  Credit Limit (₹)
                                </label>
                                <input
                                  type="number"
                                  min="1"
                                  required
                                  value={editLimitInr}
                                  onChange={(e) => setEditLimitInr(e.target.value)}
                                  className="fw-input font-mono-num w-full px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  Network
                                </label>
                                <select
                                  value={editNetwork}
                                  onChange={(e) =>
                                    setEditNetwork(
                                      e.target.value as NonNullable<AccountRecord['cardNetwork']>
                                    )
                                  }
                                  className="fw-input w-full px-2.5 py-1.5 text-xs"
                                >
                                  {NETWORKS.map((net) => (
                                    <option key={net} value={net}>
                                      {net}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  Bill Date (1–28)
                                </label>
                                <input
                                  type="number"
                                  min="1"
                                  max="28"
                                  value={editStatementDay}
                                  onChange={(e) => setEditStatementDay(e.target.value)}
                                  className="fw-input font-mono-num w-full px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  Last Day to Pay (1–28)
                                </label>
                                <input
                                  type="number"
                                  min="1"
                                  max="28"
                                  value={editDueDay}
                                  onChange={(e) => setEditDueDay(e.target.value)}
                                  className="fw-input font-mono-num w-full px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                    Valid From
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={5}
                                    value={editValidFrom}
                                    onChange={(e) =>
                                      setEditValidFrom(sanitizeMonthYearTyping(e.target.value))
                                    }
                                    placeholder="04/24"
                                    className="fw-input font-mono-num w-full px-2 py-1.5 text-xs"
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                    Valid Thru
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={5}
                                    value={editValidThru}
                                    onChange={(e) =>
                                      setEditValidThru(sanitizeMonthYearTyping(e.target.value))
                                    }
                                    placeholder="04/29"
                                    className="fw-input font-mono-num w-full px-2 py-1.5 text-xs"
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  EMI Date (1–28, opt.)
                                </label>
                                <input
                                  type="number"
                                  min="1"
                                  max="28"
                                  value={editEmiDay}
                                  onChange={(e) => setEditEmiDay(e.target.value)}
                                  placeholder="Clear to remove"
                                  className="fw-input font-mono-num w-full px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <div>
                                <label className="mb-1 block text-xs font-medium text-[#64748B] dark:text-[#A4B1C4]">
                                  EMI Amount (₹, opt.)
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  value={editEmiAmountInr}
                                  onChange={(e) => setEditEmiAmountInr(e.target.value)}
                                  placeholder="0"
                                  className="fw-input font-mono-num w-full px-2.5 py-1.5 text-xs"
                                />
                              </div>
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setActiveCardPanel(null)}
                                className="fw-btn-secondary px-3 py-1.5 text-xs"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={busy}
                                className="fw-btn-primary px-3.5 py-1.5 text-xs disabled:opacity-50"
                              >
                                Save Changes
                              </button>
                            </div>
                          </motion.form>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Credit Card Activity Ledger */}
      {creditCards.length > 0 && (
        <div className="fw-card p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-[#172033] dark:text-[#F3F6FC]">
              Credit Card Activity
            </h2>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search merchant or memo..."
                className="fw-input min-w-0 flex-1 px-3 py-1.5 text-xs sm:flex-initial"
              />
              <select
                value={filterCardId}
                onChange={(e) => setFilterCardId(e.target.value)}
                className="fw-input px-3 py-1.5 text-xs"
              >
                <option value="ALL">All Cards</option>
                {creditCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {cardTransactions.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#64748B] dark:text-[#A4B1C4]">
              No card charges or bill payments recorded yet.
            </p>
          ) : (
            <>
              {/* Mobile Stacked Activity List */}
              <div className="divide-y divide-[#E2E8F0] md:hidden dark:divide-[#26364D]">
                {cardTransactions.map((tx) => {
                  const cardObj =
                    creditCards.find((c) => c.id === tx.toAccountId) ??
                    creditCards.find((c) => c.id === tx.accountId);
                  const catObj = categories.find((c) => c.id === tx.categoryId);
                  const isSettlement = tx.type === 'CREDIT_CARD_PAYMENT';
                  const isRefund = tx.type === 'REFUND';
                  return (
                    <div
                      key={tx.id}
                      className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[#172033] dark:text-[#F3F6FC]">
                          {tx.merchant}
                        </div>
                        <div className="mt-0.5 text-xs text-[#64748B] dark:text-[#A4B1C4]">
                          {formatShortDate(tx.date, dateFormat)} · {cardObj?.name ?? 'Card'} ·{' '}
                          {isSettlement ? 'Bill Settlement' : catObj?.name ?? tx.type}
                        </div>
                      </div>
                      <div
                        className={`font-mono-num shrink-0 text-sm font-semibold ${
                          isSettlement
                            ? 'fw-text-transfer'
                            : isRefund
                              ? 'fw-text-income'
                              : 'fw-text-expense'
                        }`}
                      >
                        {isSettlement || isRefund ? '+' : '-'}
                        {formatInrFromPaise(tx.amountPaise, hideBalances)}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[#64748B] dark:border-[#26364D] dark:text-[#A4B1C4]">
                      <th className="py-2.5 pr-4 font-medium">Date</th>
                      <th className="py-2.5 pr-4 font-medium">Card</th>
                      <th className="py-2.5 pr-4 font-medium">Merchant / Description</th>
                      <th className="py-2.5 pr-4 font-medium">Type / Category</th>
                      <th className="py-2.5 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#26364D]">
                    {cardTransactions.map((tx) => {
                      const cardObj =
                        creditCards.find((c) => c.id === tx.toAccountId) ??
                        creditCards.find((c) => c.id === tx.accountId);
                      const catObj = categories.find((c) => c.id === tx.categoryId);
                      const isSettlement = tx.type === 'CREDIT_CARD_PAYMENT';
                      const isRefund = tx.type === 'REFUND';
                      return (
                        <tr
                          key={tx.id}
                          className="transition-colors duration-150 hover:bg-[#F5F7FC] dark:hover:bg-[#16243A]/60"
                        >
                          <td className="font-mono-num py-3 pr-4 text-[#64748B] whitespace-nowrap dark:text-[#A4B1C4]">
                            {formatShortDate(tx.date, dateFormat)}
                          </td>
                          <td className="py-3 pr-4 font-medium text-[#172033] whitespace-nowrap dark:text-[#F3F6FC]">
                            {cardObj?.name ?? 'Credit Card'}
                          </td>
                          <td className="py-3 pr-4 text-[#172033] dark:text-[#F3F6FC]">
                            <div className="font-medium">{tx.merchant}</div>
                            {tx.description && tx.description !== tx.merchant && (
                              <div className="text-[11px] text-[#64748B] dark:text-[#A4B1C4]">
                                {tx.description}
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-[#64748B] whitespace-nowrap dark:text-[#A4B1C4]">
                            {isSettlement ? 'Bill Settlement' : catObj?.name ?? tx.type}
                          </td>
                          <td
                            className={`font-mono-num py-3 text-right font-semibold whitespace-nowrap ${
                              isSettlement
                                ? 'fw-text-transfer'
                                : isRefund
                                  ? 'fw-text-income'
                                  : 'fw-text-expense'
                            }`}
                          >
                            {isSettlement || isRefund ? '+' : '-'}
                            {formatInrFromPaise(tx.amountPaise, hideBalances)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
