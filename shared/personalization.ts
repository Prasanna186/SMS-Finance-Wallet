export const ACCENTS = ['blue', 'teal', 'purple', 'rose'] as const;
export type WalletAccent = typeof ACCENTS[number];
export type WalletDensity = 'comfortable' | 'compact';
export const DASHBOARD_SECTIONS = ['shortcuts', 'budget', 'payments', 'spending', 'activity'] as const;
export type DashboardSection = typeof DASHBOARD_SECTIONS[number];

export interface WalletPersonalization {
  accent: WalletAccent;
  density: WalletDensity;
  sections: Record<DashboardSection, boolean>;
}

export function defaultPersonalization(): WalletPersonalization {
  return {
    accent: 'blue', density: 'comfortable',
    sections: { shortcuts: true, budget: true, payments: true, spending: true, activity: true },
  };
}

export function sanitizePersonalization(value: unknown): WalletPersonalization {
  const defaults = defaultPersonalization();
  if (!value || typeof value !== 'object') return defaults;
  const input = value as Partial<WalletPersonalization>;
  if (ACCENTS.includes(input.accent as WalletAccent)) defaults.accent = input.accent as WalletAccent;
  return defaults;
}
