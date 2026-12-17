import { useState } from 'react';
import { ACCENTS, defaultPersonalization, type WalletPersonalization } from '../../shared/personalization';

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
    <button type="button" className="fw-btn-secondary min-h-11 px-3 text-sm" onClick={() => save(defaultPersonalization())}>
      Reset personalization
    </button>
    <p role="status" className="text-xs text-[var(--fw-text-muted)]">{message}</p>
  </section>;
}
