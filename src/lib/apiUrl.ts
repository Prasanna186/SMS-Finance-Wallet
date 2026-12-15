export function apiUrl(path: string): string {
  const origin = import.meta.env.VITE_API_ORIGIN?.trim();
  if (!origin) return path;
  const url = new URL(origin);
  if (url.protocol !== 'https:') throw new Error('API origin must use HTTPS');
  return url.origin + path;
}
