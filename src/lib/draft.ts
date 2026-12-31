import type { Account, CashItem, Snapshot } from '../types/savings';
import { parseAmount } from './amount';
import { addMonths, isoDate } from './format';
import { accountKey, accountTotals, sumAmounts, toCents } from './stats';

export interface DraftAccount {
  key: string;
  id: string | null;
  bank: string;
  name: string;
  amount: string;
}

export interface DraftCashItem {
  key: string;
  id: string | null;
  name: string;
  category: string;
  amount: string;
  note: string;
}

export interface SnapshotDraft {
  id: string | null;
  month: string;
  accounts: DraftAccount[];
  income: DraftCashItem[];
  expenses: DraftCashItem[];
  removedIds: string[];
  original: Snapshot | null;
}

let lastKey = 0;
const newKey = () => `row-${++lastKey}`;

export const emptyAccount = (): DraftAccount => ({ key: newKey(), id: null, bank: '', name: '', amount: '' });
export const emptyCashItem = (): DraftCashItem => ({ key: newKey(), id: null, name: '', category: '', amount: '', note: '' });

const amountText = (amount: number | null) => amount === null ? '' : String(amount);
const draftAccount = (a: Account): DraftAccount => ({ key: newKey(), id: a.id, bank: a.bank, name: a.name, amount: amountText(a.amount) });
const draftCashItem = (item: CashItem): DraftCashItem => ({ key: newKey(), id: item.id, name: item.name, category: item.category, amount: amountText(item.amount), note: item.note });

const monthOf = (snapshot: Snapshot) => snapshot.date.slice(0, 7);
const shiftMonth = (month: string, by: number) => addMonths(`${month}-01`, by).slice(0, 7);

// The accounts rarely change, so their names come from the latest filled month before; the amounts stay blank, because an old balance left in by mistake would look like a real one.
function accountsToFill(month: string, snapshots: Snapshot[]): DraftAccount[] {
  const filled = snapshots.filter((s) => s.accounts.length);
  const source = filled.filter((s) => monthOf(s) < month).at(-1) ?? filled[0];
  return source ? source.accounts.map((a) => ({ ...draftAccount(a), id: null, amount: '' })) : [emptyAccount()];
}

export const editDraft = (snapshot: Snapshot, snapshots: Snapshot[]): SnapshotDraft => ({ id: snapshot.id, month: monthOf(snapshot), accounts: snapshot.accounts.length ? snapshot.accounts.map(draftAccount) : accountsToFill(monthOf(snapshot), snapshots), income: snapshot.income.map(draftCashItem), expenses: snapshot.expenses.map(draftCashItem), removedIds: [], original: snapshot });

// A month that exists in Notion but has no rows yet is filled in before another one is added.
export function newDraft(snapshots: Snapshot[]): SnapshotDraft {
  const empty = snapshots.find((s) => !s.accounts.length && !s.income.length && !s.expenses.length);
  if (empty) return editDraft(empty, snapshots);
  const latest = snapshots.at(-1);
  const month = latest ? shiftMonth(monthOf(latest), 1) : isoDate(new Date()).slice(0, 7);
  return { id: null, month, accounts: accountsToFill(month, snapshots), income: [], expenses: [], removedIds: [], original: null };
}

const MONTHS_OFFERED_AROUND = 12;

export function freeMonths(draft: SnapshotDraft, snapshots: Snapshot[]): string[] {
  const own = draft.original ? monthOf(draft.original) : draft.month;
  const taken = new Set(snapshots.filter((s) => s.id !== draft.id).map(monthOf));
  return Array.from({ length: 2 * MONTHS_OFFERED_AROUND + 1 }, (_, i) => shiftMonth(own, i - MONTHS_OFFERED_AROUND)).filter((month) => !taken.has(month));
}

export const draftAmount = (text: string) => text.trim() ? parseAmount(text) : null;
export const isInvalidAmount = (text: string) => text.trim() !== '' && draftAmount(text) === null;

// Rows offered or added but never filled in are left out of the save.
export const isUnusedAccount = (a: DraftAccount) => a.id === null && !a.amount.trim();
export const isUnusedCashItem = (item: DraftCashItem) => item.id === null && !item.amount.trim() && !item.name.trim();

export const previousSnapshot = (month: string, snapshots: Snapshot[]) => snapshots.find((s) => monthOf(s) === shiftMonth(month, -1) && s.accounts.some((a) => a.amount !== null)) ?? null;
export const balancesBefore = (previous: Snapshot | null) => previous && accountTotals(previous.accounts);
export const balanceBefore = (account: DraftAccount, before: Map<string, number> | null) => before?.get(accountKey(account.bank, account.name)) ?? null;

export interface DraftSummary {
  total: number;
  net: number;
  change: number | null;
  mismatch: number | null;
}

export function draftSummary(draft: SnapshotDraft, previous: Snapshot | null): DraftSummary {
  const amounts = (rows: { amount: string }[]) => rows.map((row) => ({ amount: draftAmount(row.amount) }));
  const total = sumAmounts(amounts(draft.accounts));
  const net = toCents(sumAmounts(amounts(draft.income)) - sumAmounts(amounts(draft.expenses)));
  const hasBalances = draft.accounts.some((a) => draftAmount(a.amount) !== null);
  const hasCashFlow = [...draft.income, ...draft.expenses].some((item) => draftAmount(item.amount) !== null);
  const change = previous && hasBalances ? toCents(total - sumAmounts(previous.accounts)) : null;
  return { total, net, change, mismatch: change !== null && hasCashFlow ? toCents(change - net) : null };
}

export function draftProblem(draft: SnapshotDraft): string | null {
  const accounts = draft.accounts.filter((a) => !isUnusedAccount(a));
  const items = [...draft.income, ...draft.expenses].filter((item) => !isUnusedCashItem(item));
  if ([...accounts, ...items].some((row) => isInvalidAmount(row.amount))) return 'Some amounts are not numbers.';
  if (accounts.some((a) => !a.bank || !a.name.trim())) return 'Every account needs a bank and a name.';
  if (items.some((item) => !item.category || !item.name.trim())) return 'Every income and expense needs a name and a category.';
  if ([...accounts, ...items].some((row) => !row.amount.trim())) return 'Some rows have no amount. Fill it in or remove the row.';
  if (items.some((item) => draftAmount(item.amount)! < 0)) return 'Enter income and expenses without a minus.';
  return null;
}
