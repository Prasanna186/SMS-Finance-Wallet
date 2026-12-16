export function getPrivacyContact(): string | null {
  const value = import.meta.env.VITE_SUPPORT_EMAIL?.trim();
  return value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : null;
}
