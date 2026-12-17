/** Accept an optional, real calendar date in YYYY-MM-DD form. */
export function validDateOfBirth(value: string, today = new Date().toISOString().slice(0, 10)): boolean {
  if (value === '') return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > today) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
