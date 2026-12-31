import type { Account, CashItem, Snapshot } from '../../types/savings';
import { nameKey } from '../names';
import { groupBy } from '../stats';
import { NotionClient, NotionError, type NotionPage, type NotionPropertySchema, type NotionRichText } from './notionClient';

// Database and property names on the "Finanse 2026" page in Notion.
export const SNAPSHOTS_DATABASE = 'Snapshoty';
export const SNAPSHOT_PROPERTIES = { name: 'Nazwa', date: 'Data', savings: 'Oszczędności', income: 'Przychody', expenses: 'Wydatki' } as const;
export const ACCOUNT_PROPERTIES = { name: 'Nazwa', snapshot: 'Snapshot', bank: 'Bank', amount: 'Kwota' } as const;
export const CASH_PROPERTIES = { name: 'Nazwa', snapshot: 'Snapshot', category: 'Kategoria', amount: 'Kwota', note: 'Uwagi' } as const;

export interface DataSources {
  snapshots: string;
  savings: string;
  income: string;
  expenses: string;
}

export interface FinanceOptions {
  banks: string[];
  incomeCategories: string[];
  expenseCategories: string[];
}

export interface FinanceImport {
  sources: DataSources;
  options: FinanceOptions;
  snapshots: Snapshot[];
  undatedSnapshots: string[];
  unlinkedRows: string[];
  fetchedAt: string;
}

function text(page: NotionPage, property: string): string {
  const value = page.properties[property];
  const parts = value?.type === 'title' ? value.title : value?.type === 'rich_text' ? value.rich_text : [];
  return (parts as NotionRichText[]).map((part) => part.plain_text).join('').trim();
}

function number(page: NotionPage, property: string): number | null {
  const value = page.properties[property];
  return value?.type === 'number' && typeof value.number === 'number' ? value.number : null;
}

function option(page: NotionPage, property: string): string {
  const value = page.properties[property];
  return value?.type === 'select' ? (value.select as { name: string } | null)?.name ?? '' : '';
}

function date(page: NotionPage, property: string): string | null {
  const value = page.properties[property];
  return value?.type === 'date' ? (value.date as { start: string } | null)?.start.slice(0, 10) ?? null : null;
}

function relatedId(page: NotionPage, property: string): string | null {
  const value = page.properties[property];
  return value?.type === 'relation' ? (value.relation as { id: string }[])[0]?.id ?? null : null;
}

const toAccount = (page: NotionPage): Account => ({ id: page.id, bank: option(page, ACCOUNT_PROPERTIES.bank), name: text(page, ACCOUNT_PROPERTIES.name), amount: number(page, ACCOUNT_PROPERTIES.amount), url: page.url });

const toCashItem = (page: NotionPage): CashItem => ({ id: page.id, name: text(page, CASH_PROPERTIES.name), category: option(page, CASH_PROPERTIES.category), amount: number(page, CASH_PROPERTIES.amount), note: text(page, CASH_PROPERTIES.note), url: page.url });

export function buildSnapshots(pages: Record<keyof DataSources, NotionPage[]>): Pick<FinanceImport, 'snapshots' | 'undatedSnapshots' | 'unlinkedRows'> {
  const snapshotIds = new Set(pages.snapshots.map((page) => page.id));
  const linkedSnapshot = (page: NotionPage) => { const id = relatedId(page, ACCOUNT_PROPERTIES.snapshot); return id && snapshotIds.has(id) ? id : null; };
  const rows = { savings: groupBy(pages.savings, linkedSnapshot), income: groupBy(pages.income, linkedSnapshot), expenses: groupBy(pages.expenses, linkedSnapshot) };
  const undatedSnapshots: string[] = [];
  const snapshots = pages.snapshots.flatMap((page): Snapshot[] => {
    const day = date(page, SNAPSHOT_PROPERTIES.date);
    if (!day) { undatedSnapshots.push(text(page, SNAPSHOT_PROPERTIES.name) || 'Untitled'); return []; }
    const accounts = (rows.savings.get(page.id) ?? []).map(toAccount).sort((a, b) => nameKey(a.bank).localeCompare(nameKey(b.bank)) || (b.amount ?? 0) - (a.amount ?? 0));
    const cashItems = (items: NotionPage[] | undefined) => (items ?? []).map(toCashItem).sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0));
    return [{ id: page.id, date: day, accounts, income: cashItems(rows.income.get(page.id)), expenses: cashItems(rows.expenses.get(page.id)), url: page.url }];
  });
  const unlinkedRows = [rows.savings, rows.income, rows.expenses].flatMap((groups) => (groups.get(null) ?? []).map((page) => text(page, ACCOUNT_PROPERTIES.name) || 'Untitled'));
  return { snapshots: snapshots.sort((a, b) => a.date.localeCompare(b.date)), undatedSnapshots, unlinkedRows };
}

function requireProperties(schema: Record<string, NotionPropertySchema>, database: string, properties: Record<string, string>) {
  const missing = Object.values(properties).filter((property) => !schema[property]);
  if (missing.length) throw new NotionError(400, 'missing_property', `The ${database} database has no ${missing.map((m) => `"${m}"`).join(', ')} property. Paste the link to the whole Finanse 2026 page.`);
}

const optionNames = (property: NotionPropertySchema | undefined) => property?.select?.options.map((o) => o.name) ?? [];

// The link can lead to the page holding the four databases or straight to Snapshoty, whose relations point to the other three.
export async function importFinance(token: string, linkedId: string, onProgress: (message: string) => void): Promise<FinanceImport> {
  const client = new NotionClient(token);
  onProgress('Connecting…');
  const databases = await client.childDatabases(linkedId);
  const snapshotsDatabase = databases.find((d) => nameKey(d.title) === nameKey(SNAPSHOTS_DATABASE));
  if (databases.length && !snapshotsDatabase) throw new NotionError(400, 'missing_database', `This page has no ${SNAPSHOTS_DATABASE} database. Paste the link to the Finanse 2026 page.`);
  const snapshotsSource = await client.retrieveDataSourceId(snapshotsDatabase?.id ?? linkedId);
  const snapshotSchema = await client.retrieveDataSourceSchema(snapshotsSource);
  requireProperties(snapshotSchema, SNAPSHOTS_DATABASE, SNAPSHOT_PROPERTIES);
  const related = (property: string) => {
    const id = snapshotSchema[property]?.relation?.data_source_id;
    if (!id) throw new NotionError(400, 'missing_relation', `"${property}" in ${SNAPSHOTS_DATABASE} does not link to a database the integration can read. Connect it to the whole Finanse 2026 page.`);
    return id;
  };
  const sources: DataSources = { snapshots: snapshotsSource, savings: related(SNAPSHOT_PROPERTIES.savings), income: related(SNAPSHOT_PROPERTIES.income), expenses: related(SNAPSHOT_PROPERTIES.expenses) };

  const [savingsSchema, incomeSchema, expensesSchema] = await Promise.all([client.retrieveDataSourceSchema(sources.savings), client.retrieveDataSourceSchema(sources.income), client.retrieveDataSourceSchema(sources.expenses)]);
  requireProperties(savingsSchema, SNAPSHOT_PROPERTIES.savings, ACCOUNT_PROPERTIES);
  requireProperties(incomeSchema, SNAPSHOT_PROPERTIES.income, CASH_PROPERTIES);
  requireProperties(expensesSchema, SNAPSHOT_PROPERTIES.expenses, CASH_PROPERTIES);
  const options: FinanceOptions = { banks: optionNames(savingsSchema[ACCOUNT_PROPERTIES.bank]), incomeCategories: optionNames(incomeSchema[CASH_PROPERTIES.category]), expenseCategories: optionNames(expensesSchema[CASH_PROPERTIES.category]) };

  const loaded = { snapshots: 0, savings: 0, income: 0, expenses: 0 };
  const load = (key: keyof DataSources) => client.queryAllPages(sources[key], (count) => { loaded[key] = count; onProgress(`Loading… ${Object.values(loaded).reduce((a, b) => a + b, 0)} rows`); });
  const [snapshots, savings, income, expenses] = await Promise.all([load('snapshots'), load('savings'), load('income'), load('expenses')]);
  return { sources, options, ...buildSnapshots({ snapshots, savings, income, expenses }), fetchedAt: new Date().toISOString() };
}
