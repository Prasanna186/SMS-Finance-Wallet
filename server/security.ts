/** Bounded, process-local fixed-window limiter. Use a shared store across replicas. */
export function createRateLimiter(maxRequests: number, windowMs: number, maxKeys = 10000, clock = Date.now) {
  const entries = new Map<string, { count: number; resetAt: number }>();
  return (key: string): { allowed: boolean; retryAfter: number } => {
    const now = clock();
    let entry = entries.get(key);
    if (!entry || entry.resetAt <= now) {
      if (!entry && entries.size >= maxKeys) {
        for (const [storedKey, stored] of entries) {
          if (stored.resetAt <= now) entries.delete(storedKey);
        }
        if (entries.size >= maxKeys) return { allowed: false, retryAfter: Math.ceil(windowMs / 1000) };
      }
      entry = { count: 0, resetAt: now + windowMs };
      entries.set(key, entry);
    }
    if (entry.count >= maxRequests) {
      return { allowed: false, retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
    }
    entry.count += 1;
    return { allowed: true, retryAfter: 0 };
  };
}
