import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../lib/theme.ts';

interface ThemeSwitcherProps {
  value: ThemeMode;
  onChange: (mode: ThemeMode) => void;
  compact?: boolean;
  disabled?: boolean;
}

const OPTIONS: Array<{
  value: ThemeMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({
  value,
  onChange,
  compact = false,
  disabled = false,
}) => {
  return (
    <div
      role="radiogroup"
      aria-label="Appearance mode"
      className={`inline-flex items-center gap-1 rounded-[10px] border border-[#E2E8F0] bg-[#EEF2F9] p-1 dark:border-[#26364D] dark:bg-[#08111F] ${
        compact ? '' : 'w-full sm:w-auto'
      }`}
    >
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${opt.label} theme`}
            title={`${opt.label} appearance`}
            disabled={disabled}
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-[8px] font-medium transition-all duration-150 ${
              compact
                ? 'min-h-[32px] px-2.5 py-1 text-xs'
                : 'min-h-[36px] flex-1 px-3 py-1.5 text-xs sm:flex-initial'
            } ${
              active
                ? 'bg-white text-[var(--fw-primary)] shadow-xs dark:bg-[#101C2E] dark:text-[var(--fw-primary)]'
                : 'text-[#64748B] hover:text-[#172033] dark:text-[#A4B1C4] dark:hover:text-[#F3F6FC]'
            } disabled:opacity-50`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            {!compact && <span>{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
};
