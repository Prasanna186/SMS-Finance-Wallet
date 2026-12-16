import { useState } from 'react';
import { ACCENTS, DASHBOARD_SECTIONS, defaultPersonalization, type DashboardSection, type WalletPersonalization } from '../../shared/personalization';

const sectionLabels: Record<DashboardSection, string> = {
  shortcuts: 'Quick actions', budget: 'Monthly budget', payments: 'Upcoming payments',
  spending: 'Spending breakdown', activity: 'Recent activity',
};

export function PersonalizationSettings({ value, onChange }: {
  value: WalletPersonalization; onChange: (value: WalletPersonalization) => boolean;
}) {
  const [message, setMessage] = useState('');
  function save(next: WalletPersonalization) {
    setMessage(onChange(next) ? 'Personalization saved on this device.' : 'Applied for this session. Device storage is unavailable.');
  }
  return <section className="fw-card space-y-4 p-4 sm:p-5">
    <div>
      <h2 className="font-semibold">Personalize your wallet</h2>
      <p className="mt-1 text-xs text-[var(--fw-text-muted)]">Appearance and dashboard settings for this account on this device.</p>
    </div>
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Accent colour</legend>
      <div className="grid grid-cols-4 gap-2">
        {ACCENTS.map(accent => <label key={accent} className="personalization-option">
          <input type="radio" name="wallet-accent" value={accent} checked={value.accent === accent}
            onChange={() => save({ ...value, accent })} />
          <span className={'accent-swatch swatch-' + accent} aria-hidden="true" />
          <span className="capitalize">{accent}</span>
        </label>)}
      </div>
    </fieldset>
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Display density</legend>
      <div className="grid grid-cols-2 gap-2">
        {(['comfortable', 'compact'] as const).map(density => <label key={density} className="personalization-option">
          <input type="radio" name="wallet-density" checked={value.density === density}
            onChange={() => save({ ...value, density })} />
          <span className="capitalize">{density}</span>
        </label>)}
      </div>
    </fieldset>
    <fieldset className="border-t border-[var(--fw-border)] pt-3">
      <legend className="pr-2 text-sm font-medium">Dashboard sections</legend>
      {DASHBOARD_SECTIONS.map(section => <label key={section} className="flex min-h-11 items-center justify-between gap-3 text-sm">
        <span>{sectionLabels[section]}</span>
        <input type="checkbox" role="switch" className="size-5 accent-[var(--fw-secondary)]"
          checked={value.sections[section]} onChange={e => save({
            ...value, sections: { ...value.sections, [section]: e.target.checked },
          })} />
      </label>)}
    </fieldset>
    <button type="button" className="fw-btn-secondary min-h-11 px-3 text-sm" onClick={() => save(defaultPersonalization())}>
      Reset personalization
    </button>
    <p role="status" className="text-xs text-[var(--fw-text-muted)]">{message}</p>
  </section>;
}
