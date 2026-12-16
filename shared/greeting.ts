export function greetingForTime(now: Date, timezone: string): string {
  let hour: number;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone, hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(now);
    hour = Number(parts.find(part => part.type === 'hour')?.value);
  } catch {
    hour = now.getHours();
  }
  if (!Number.isFinite(hour)) hour = now.getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17 && hour < 21) return 'Good evening';
  return 'Good night';
}

export function greetingName(name: string): string {
  return name.trim().split(/\s+/)[0] || 'there';
}
