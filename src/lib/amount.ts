// "28000", "28 000,50", "28.000" and "3,600.00" are all typed in by hand: the last separator is a decimal point unless exactly three digits follow it.
export function parseAmount(text: string): number | null {
  const compact = text.replace(/\s/g, '').replace('−', '-');
  const decimal = compact.match(/[.,](\d{1,2})$/);
  const whole = (decimal ? compact.slice(0, -decimal[0].length) : compact).replace(/[.,]/g, '');
  return /^-?\d+$/.test(whole) ? Number(`${whole}.${decimal?.[1] ?? '0'}`) : null;
}
