import type { Account, Snapshot } from '../types/savings';
import { addMonths, monthStart } from './format';
import { accountKey, sumAmounts, toCents } from './stats';

export interface Month {
  snapshot: Snapshot;
  month: string;
  date: string;
  accounts: Account[];
  total: number | null;
  income: number | null;
  expenses: number | null;
  gain: number | null;
  gainSource: 'balances' | 'cash-flow' | null;
  previousGain: number | null;
  // How much the change in balances differs from income minus expenses; the two must agree to the grosz.
  mismatch: number | null;
}

export type GainMonth = Month & { gain: number };
export type BalanceMonth = Month & { total: number };
export type CashFlowMonth = Month & { income: number; expenses: number };

export const hasGain = (m: Month): m is GainMonth => m.gain !== null;
export const hasBalance = (m: Month): m is BalanceMonth => m.total !== null;
export const hasCashFlow = (m: Month): m is CashFlowMonth => m.income !== null;
export const isEmptyMonth = (m: Month) => m.total === null && m.income === null;

export const isNextMonth = (previous: string, month: string) => addMonths(`${previous}-01`, 1) === `${month}-01`;

// Balances are exact, but give a gain only next to those of the month before; without them the month's own income and expenses give the same number.
export function toMonths(snapshots: Snapshot[]): Month[] {
  const months: Month[] = [];
  for (const snapshot of snapshots) {
    const month = snapshot.date.slice(0, 7);
    const last = months.at(-1);
    const previous = last && isNextMonth(last.month, month) ? last : null;
    const accounts = snapshot.accounts.filter((a) => a.amount !== null);
    const total = accounts.length ? sumAmounts(accounts) : null;
    const cashFlow = [...snapshot.income, ...snapshot.expenses].some((item) => item.amount !== null);
    const income = cashFlow ? sumAmounts(snapshot.income) : null;
    const expenses = cashFlow ? sumAmounts(snapshot.expenses) : null;
    const change = total !== null && previous && previous.total !== null ? toCents(total - previous.total) : null;
    const net = income !== null && expenses !== null ? toCents(income - expenses) : null;
    const mismatch = change !== null && net !== null && toCents(change - net) !== 0 ? toCents(change - net) : null;
    months.push({ snapshot, month, date: snapshot.date, accounts, total, income, expenses, gain: change ?? net, gainSource: change !== null ? 'balances' : net !== null ? 'cash-flow' : null, previousGain: previous?.gain ?? null, mismatch });
  }
  return months;
}

export type PeriodKey = 'last3' | 'last6' | 'last12' | 'all' | 'custom' | `y${string}`;

export interface MonthRange {
  from: string;
  to: string;
}

// "Last 3 months" counts back from the newest month with data, since the current one is filled in only after it ends.
export function inPeriod(months: Month[], key: PeriodKey, custom: MonthRange): Month[] {
  if (key === 'custom') return months.filter((m) => m.month >= custom.from && m.month <= custom.to);
  if (key === 'all') return months;
  if (key.startsWith('y')) return months.filter((m) => m.month.startsWith(key.slice(1)));
  const newest = months.filter((m) => !isEmptyMonth(m)).at(-1);
  if (!newest) return months;
  const first = addMonths(monthStart(newest.date), 1 - Number(key.slice(4))).slice(0, 7);
  return months.filter((m) => m.month >= first);
}

// Accounts listed in an earlier month but no longer in this one, latest entry of each. One that is listed without an amount is not closed, its balance is just not known yet.
export function closedAccounts(current: BalanceMonth, earlier: BalanceMonth[]): Account[] {
  const listed = new Set(current.snapshot.accounts.map((a) => accountKey(a.bank, a.name)));
  const latest = new Map(earlier.flatMap((m) => m.accounts).map((a) => [accountKey(a.bank, a.name), a]));
  return [...latest].filter(([key]) => !listed.has(key)).map(([, account]) => ({ ...account, amount: 0 }));
}
