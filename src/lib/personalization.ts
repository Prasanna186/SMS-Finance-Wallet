import { useCallback, useEffect, useState } from 'react';
import { defaultPersonalization, sanitizePersonalization, type WalletPersonalization } from '../../shared/personalization';

const keyFor = (uid: string) => `wallet-personalization:${uid}`;
function read(uid: string | undefined): WalletPersonalization {
  if (!uid) return defaultPersonalization();
  try {
    return sanitizePersonalization(JSON.parse(localStorage.getItem(keyFor(uid)) ?? 'null'));
  } catch { return defaultPersonalization(); }
}

export function useWalletPersonalization(uid: string | undefined) {
  const [stored, setStored] = useState(() => ({ uid, value: read(uid) }));
  const value = stored.uid === uid ? stored.value : read(uid);
  useEffect(() => {
    setStored({ uid, value: read(uid) });
    const onStorage = (event: StorageEvent) => {
      if (uid && (event.key === keyFor(uid) || event.key === null)) setStored({ uid, value: read(uid) });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [uid]);
  useEffect(() => {
    const root = document.documentElement;
    if (uid) {
      root.dataset.walletAccent = value.accent;
      root.dataset.walletDensity = value.density;
    } else {
      delete root.dataset.walletAccent;
      delete root.dataset.walletDensity;
    }
  }, [uid, value.accent, value.density]);

  const update = useCallback((next: WalletPersonalization): boolean => {
    if (!uid) return false;
    const clean = sanitizePersonalization(next);
    setStored({ uid, value: clean });
    try { localStorage.setItem(keyFor(uid), JSON.stringify(clean)); return true; }
    catch { return false; }
  }, [uid]);
  return { personalization: value, updatePersonalization: update };
}
