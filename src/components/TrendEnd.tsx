import { MONTHS, shiftMonth } from '../lib/format';

const YEARS_OFFERED = 30;

// Two lists instead of <input type="month">, which has no picker in Firefox and Safari on a computer.
export function TrendEnd({ start, end, onChange }: { start: string; end: string; onChange: (month: string) => void }) {
  const first = shiftMonth(start, 1);
  const [year = '', month = ''] = end.split('-');
  const firstYear = Number(first.slice(0, 4));
  const years = Array.from({ length: Math.max(YEARS_OFFERED, Number(year) - firstYear) + 1 }, (_, i) => String(firstYear + i));
  const change = (next: string) => onChange(next < first ? first : next);
  return (
    <span className="trend-end">
      until
      <select aria-label="Trend end month" value={month} onChange={(e) => change(`${year}-${e.target.value}`)}>{MONTHS.map((name, i) => { const value = String(i + 1).padStart(2, '0'); return <option key={value} value={value} disabled={`${year}-${value}` < first}>{name}</option>; })}</select>
      <select aria-label="Trend end year" value={year} onChange={(e) => change(`${e.target.value}-${month}`)}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
    </span>
  );
}
