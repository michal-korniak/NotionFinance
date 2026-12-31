import type { Snapshot } from '../../types/savings';
import { draftAmount, isUnusedAccount, isUnusedCashItem, type DraftAccount, type DraftCashItem, type SnapshotDraft } from '../draft';
import { monthEnd } from '../format';
import type { NotionClient } from './notionClient';
import { ACCOUNT_PROPERTIES, CASH_PROPERTIES, SNAPSHOT_PROPERTIES, type DataSources } from './notionFinance';

// Carries the draft with the ids of the rows already created, so saving again continues instead of creating them twice.
export class SaveError extends Error {
  readonly draft: SnapshotDraft;

  constructor(message: string, draft: SnapshotDraft) {
    super(message);
    this.draft = draft;
  }
}

const POLISH_MONTHS = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
const snapshotName = (month: string) => `${POLISH_MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

const richText = (content: string) => content ? [{ type: 'text', text: { content } }] : [];
const title = (content: string) => ({ title: richText(content) });
const select = (name: string) => ({ select: name ? { name } : null });

type Properties = Record<string, unknown>;

const monthProperties = (month: string): Properties => ({ [SNAPSHOT_PROPERTIES.name]: title(snapshotName(month)), [SNAPSHOT_PROPERTIES.date]: { date: { start: monthEnd(month) } } });
const accountProperties = (a: { name: string; bank: string; amount: number | null }): Properties => ({ [ACCOUNT_PROPERTIES.name]: title(a.name), [ACCOUNT_PROPERTIES.bank]: select(a.bank), [ACCOUNT_PROPERTIES.amount]: { number: a.amount } });
const cashProperties = (item: { name: string; category: string; amount: number | null; note: string }): Properties => ({ [CASH_PROPERTIES.name]: title(item.name), [CASH_PROPERTIES.category]: select(item.category), [CASH_PROPERTIES.amount]: { number: item.amount }, [CASH_PROPERTIES.note]: { rich_text: richText(item.note) } });

const fromDraftAccount = (a: DraftAccount) => accountProperties({ name: a.name.trim(), bank: a.bank, amount: draftAmount(a.amount) });
const fromDraftCashItem = (item: DraftCashItem) => cashProperties({ name: item.name.trim(), category: item.category, amount: draftAmount(item.amount), note: item.note.trim() });

const changedProperties = (next: Properties, original: Properties | undefined) => original ? Object.fromEntries(Object.entries(next).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(original[key]))) : next;

export async function saveSnapshot(client: NotionClient, sources: DataSources, source: SnapshotDraft, onProgress: (message: string) => void): Promise<void> {
  const draft = structuredClone(source);
  const { original } = draft;
  const originalRows = new Map<string, Properties>([...(original?.accounts ?? []).map((a): [string, Properties] => [a.id, accountProperties(a)]), ...[...(original?.income ?? []), ...(original?.expenses ?? [])].map((item): [string, Properties] => [item.id, cashProperties(item)])]);
  let written = 0;
  const step = () => onProgress(`Saving… ${++written} rows`);

  const saveRow = async (row: { id: string | null }, dataSourceId: string, properties: Properties, snapshotId: string) => {
    if (!row.id) { step(); row.id = (await client.createPage(dataSourceId, { ...properties, [ACCOUNT_PROPERTIES.snapshot]: { relation: [{ id: snapshotId }] } })).id; return; }
    const changes = changedProperties(properties, originalRows.get(row.id));
    if (Object.keys(changes).length) { step(); await client.updatePage(row.id, { properties: changes }); }
  };

  try {
    if (!draft.id) { step(); draft.id = (await client.createPage(sources.snapshots, monthProperties(draft.month))).id; }
    else if (draft.month !== original?.date.slice(0, 7)) { step(); await client.updatePage(draft.id, { properties: monthProperties(draft.month) }); }

    for (const account of draft.accounts.filter((a) => !isUnusedAccount(a))) await saveRow(account, sources.savings, fromDraftAccount(account), draft.id);
    for (const item of draft.income.filter((i) => !isUnusedCashItem(i))) await saveRow(item, sources.income, fromDraftCashItem(item), draft.id);
    for (const item of draft.expenses.filter((i) => !isUnusedCashItem(i))) await saveRow(item, sources.expenses, fromDraftCashItem(item), draft.id);

    while (draft.removedIds.length) { step(); await client.updatePage(draft.removedIds[0]!, { in_trash: true }); draft.removedIds.shift(); }
  } catch (e) {
    throw new SaveError(e instanceof Error ? e.message : String(e), draft);
  }
}

// Notion does not trash related rows with the snapshot. The snapshot goes last, so a delete that fails halfway still shows up and can be repeated.
export async function trashSnapshot(client: NotionClient, snapshot: Snapshot, onProgress: (message: string) => void): Promise<void> {
  const ids = [...snapshot.accounts, ...snapshot.income, ...snapshot.expenses, snapshot].map((row) => row.id);
  for (const [i, id] of ids.entries()) { onProgress(`Deleting… ${i + 1} of ${ids.length} rows`); await client.updatePage(id, { in_trash: true }); }
}
