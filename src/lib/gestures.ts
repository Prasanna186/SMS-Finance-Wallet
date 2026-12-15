export function swipeAction(dx: number) {
  return dx >= 78 ? 'edit' : dx <= -78 ? 'recycle' : null;
}
export function pullDistance(dx:number, dy:number) {
  if (dy < 0 || Math.abs(dx) > dy + 6) return null;
  return Math.min(120,dy);
}
