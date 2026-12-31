export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Notion dates are calendar days; parsing them as local midnight keeps them on the right day in every time zone.
export function parseDate(s: string): Date {
  const [y = 1970, m = 1, d = 1] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const monthStart = (s: string) => `${s.slice(0, 7)}-01`;
export const addMonths = (s: string, n: number) => { const d = parseDate(s); return isoDate(new Date(d.getFullYear(), d.getMonth() + n, 1)); };

export const monthEnd = (month: string) => { const d = parseDate(`${month}-01`); return isoDate(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };

const MINUS = '−';
const grouped = (n: number, digits: number) => { const text = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }); return n < 0 && /[1-9]/.test(text) ? `${MINUS}${text}` : text; };

export const fmt = (n: number) => grouped(n, 0);
export const fmtZl = (n: number) => `${fmt(n)} zł`;
export const fmtExact = (n: number) => `${grouped(n, 2)} zł`;
export const fmtSigned = (n: number) => Math.round(n) > 0 ? `+${fmtZl(n)}` : fmtZl(n);
export const fmtAxis = (n: number) => Math.abs(n) >= 1e6 ? `${grouped(n / 1e6, 2)}M` : Math.abs(n) >= 1e3 ? `${grouped(n / 1e3, n % 1000 ? 1 : 0)}k` : fmt(n);
export const fmtCompact = (n: number) => Math.abs(n) >= 1e6 ? `${grouped(n / 1e6, 2)}M` : Math.abs(n) >= 1e3 ? `${grouped(n / 1e3, 1)}k` : fmt(n);
export const fmtPct = (n: number) => `${grouped(n * 100, Math.abs(n) < 0.1 ? 1 : 0)}%`;
export const fmtShortDate = (s: string) => { const d = parseDate(s); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
export const fmtDate = (s: string) => `${fmtShortDate(s)} ${s.slice(0, 4)}`;
export const fmtMonth = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
export const plural = (n: number, word: string) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;
