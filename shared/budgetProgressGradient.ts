export const budgetProgressGradient = 'linear-gradient(to right, #16a34a 0%, #16a34a 25%, #eab308 37.5%, #eab308 62.5%, #dc2626 75%, #dc2626 100%)';

export function budgetRiskLevel(percent: number): 'safe' | 'moderate' | 'high' {
  if (!Number.isFinite(percent) || percent <= 25) return 'safe';
  return percent <= 62.5 ? 'moderate' : 'high';
}

export function budgetProgressClip(percent: number): string {
  const filled = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  return `inset(0 ${100 - filled}% 0 0 round 999px)`;
}
