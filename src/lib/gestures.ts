export function swipeAction(dx: number) {
  return dx >= 78 ? 'edit' : dx <= -78 ? 'recycle' : null;
}
export function pullDistance(dx:number, dy:number) {
  if (dy < 0 || Math.abs(dx) > dy + 6) return null;
  return Math.min(120,dy);
}

export function cardGesture(dx: number, dy: number): 'swipe' | 'tap' | 'other' {
  if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.5) return 'swipe';
  if (Math.hypot(dx, dy) <= 12) return 'tap';
  return 'other';
}

export function isCardDoubleTap(
  previous: { time: number; x: number; y: number } | null,
  current: { time: number; x: number; y: number }
): boolean {
  return !!previous && current.time - previous.time >= 0 && current.time - previous.time <= 380 &&
    Math.hypot(current.x - previous.x, current.y - previous.y) <= 32;
}
