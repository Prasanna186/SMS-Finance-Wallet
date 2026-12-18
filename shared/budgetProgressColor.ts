const GREEN = [22, 163, 74] as const;
const YELLOW = [234, 179, 8] as const;
const RED = [220, 38, 38] as const;

function blend(from: readonly number[], to: readonly number[], fraction: number): string {
  return `rgb(${from.map((channel, index) => Math.round(channel + (to[index] - channel) * fraction)).join(', ')})`;
}

export function budgetProgressColor(percent: number): string {
  if (!Number.isFinite(percent) || percent <= 25) return blend(GREEN, GREEN, 0);
  if (percent < 37.5) return blend(GREEN, YELLOW, (percent - 25) / 12.5);
  if (percent <= 62.5) return blend(YELLOW, YELLOW, 0);
  if (percent < 75) return blend(YELLOW, RED, (percent - 62.5) / 12.5);
  return blend(RED, RED, 0);
}
