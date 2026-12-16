export const CLOUD_SNAPSHOT_MAX_BYTES = 150000;
export const CLOUD_SNAPSHOT_SLOTS = 3;

export function cloudSnapshotSlot(now: number): string {
  return `slot${Math.floor(now / 86400000) % CLOUD_SNAPSHOT_SLOTS}`;
}

export function sameUtcDay(first: number, second: number): boolean {
  return Math.floor(first / 86400000) === Math.floor(second / 86400000);
}
