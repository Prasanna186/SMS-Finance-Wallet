import { useState } from 'react';
import { ACCENTS, defaultPersonalization, type WalletPersonalization } from '../../shared/personalization';

export function PersonalizationSettings({ value, onChange }: {
  value: WalletPersonalization; onChange: (value: WalletPersonalization) => boolean;
}) {
  const [message, setMessage] = useState('');
  function save(next: WalletPersonalization) {
    setMessage(onChange(next) ? 'Personalization saved on this device.' : 'Applied for this session. Device storage is unavailable.');
  }
  return <section className="fw-card space-y-2.5 p-3 sm:p-4">
    <div>
      <h2 className="font-semibold">Personalize your wallet</h2>
    </div>
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Accent colour</legend>
      <div className="grid grid-cols-4 gap-2">
        {ACCENTS.map(accent => <label key={accent} className="personalization-option wallet-accent-option">
          <input type="radio" className="sr-only" name="wallet-accent" value={accent} checked={value.accent === accent}
            onChange={() => save({ ...value, accent })} />
          <span className={'accent-swatch swatch-' + accent} aria-hidden="true" />
          <span className="capitalize">{accent}</span>
        </label>)}
      </div>
    </fieldset>
    <button type="button" className="fw-btn-secondary min-h-9 px-3 text-xs" onClick={() => save(defaultPersonalization())}>
      Reset personalization
    </button>
    {message && <p role="status" className="text-xs text-[var(--fw-text-muted)]">{message}</p>}
  </section>;
}
