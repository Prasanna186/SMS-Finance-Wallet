import { useEffect, useState } from 'react';
import { greetingForTime, greetingName } from '../../shared/greeting';

export function WalletGreeting({ name, timezone }: { name: string; timezone: string }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return <header className="min-w-0">
    <h1 className="break-words font-display text-2xl font-semibold tracking-tight text-[var(--fw-text)] sm:text-3xl">
      {greetingForTime(now, timezone)}, {greetingName(name)}
    </h1>
    <p className="mt-1 text-sm text-[var(--fw-text-muted)]">Here’s your wallet overview.</p>
  </header>;
}
