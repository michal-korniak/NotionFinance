import type { Account, CashItem } from '../types/savings';
import { shiftMonth } from './format';
import { nameKey, shortAccountName } from './names';

export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
export const average = (values: number[]) => values.length ? sum(values) / values.length : 0;
export const sumAmounts = (rows: { amount: number | null }[]) => toCents(sum(rows.map((row) => row.amount ?? 0)));
export const accountKey = (bank: string, name: string) => `${nameKey(bank)}|${nameKey(shortAccountName(bank, name))}`;

// Adding up floats leaves tails such as 0.30000000000000004, which would break comparisons to the grosz.
export function toCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) { const k = key(item); const group = groups.get(k); if (group) group.push(item); else groups.set(k, [item]); }
  return groups;
}

export interface TrendPoint {
  month: string;
  total: number;
}

export interface Trend {
  gainPerMonth: number;
  // Starts with the last known balance, so the line continues from it.
  points: TrendPoint[];
}

export function projectTrend(month: string, total: number, gainPerMonth: number, endMonth: string): Trend {
  const points = [{ month, total }];
  while (points.at(-1)!.month < endMonth) points.push({ month: shiftMonth(month, points.length), total: toCents(total + gainPerMonth * points.length) });
  return { gainPerMonth, points };
}

export const bankTotals = (accounts: Account[]) => [...groupBy(accounts, (a) => a.bank)].map(([bank, rows]) => ({ bank, accounts: rows, total: sumAmounts(rows) })).sort((a, b) => b.total - a.total);
export const accountTotals = (accounts: Account[]) => new Map([...groupBy(accounts, (a) => accountKey(a.bank, a.name))].map(([key, rows]) => [key, sumAmounts(rows)]));
export const categoryTotals = (items: CashItem[]) => [...groupBy(items, (item) => item.category)].map(([category, rows]) => ({ category, items: [...rows].sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0)), total: sumAmounts(rows) })).sort((a, b) => b.total - a.total);
