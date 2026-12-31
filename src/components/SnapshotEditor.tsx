import { useEffect, useRef, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import type { Snapshot } from '../types/savings';
import type { SavingsController } from '../hooks/useSavings';
import { balanceBefore, balancesBefore, draftAmount, draftProblem, draftSummary, emptyAccount, emptyCashItem, freeMonths, isInvalidAmount, previousSnapshot, type DraftAccount, type DraftCashItem, type SnapshotDraft } from '../lib/draft';
import { fmtExact, fmtMonth } from '../lib/format';
import type { FinanceOptions } from '../lib/notion/notionFinance';
import { SaveError } from '../lib/notion/notionSave';
import { sum } from '../lib/stats';
import { Change } from './tables';

// Notion's limit for one piece of text.
const MAX_TEXT = 2000;

type CashList = 'income' | 'expenses';

interface SnapshotEditorProps {
  initial: SnapshotDraft;
  snapshots: Snapshot[];
  options: FinanceOptions;
  controller: SavingsController;
  onClose: () => void;
}

function OptionSelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (value: string) => void }) {
  return <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}><option value="">{label}</option>{[...new Set([...options, value])].filter(Boolean).map((name) => <option key={name} value={name}>{name}</option>)}</select>;
}

function AmountInput({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (value: string) => void }) {
  return <input className="amount" aria-label={label} aria-invalid={isInvalidAmount(value)} placeholder={placeholder} autoComplete="off" value={value} onFocus={(e) => e.target.select()} onChange={(e) => onChange(e.target.value)} />;
}

export function SnapshotEditor({ initial, snapshots, options, controller, onClose }: SnapshotEditorProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [partlySaved, setPartlySaved] = useState(false);
  const busy = controller.loading !== null;
  const { original } = initial;
  const previous = previousSnapshot(draft.month, snapshots);
  const before = balancesBefore(previous);
  const summary = draftSummary(draft, previous);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { if (!partlySaved) setError(null); }, [draft, partlySaved]);

  const close = () => {
    if (busy) return;
    if (draft !== initial && !window.confirm(partlySaved ? 'Only part of this was saved to Notion. Close without saving the rest?' : 'Discard your changes?')) return;
    onClose();
    if (partlySaved) void controller.refresh();
  };

  const save = async () => {
    const problem = draftProblem(draft);
    if (problem) { setError(problem); return; }
    setError(null);
    try {
      await controller.saveSnapshot(draft);
      onClose();
    } catch (e) {
      if (e instanceof SaveError) { setDraft(e.draft); setPartlySaved(true); }
      setError(`Not everything was saved. ${e instanceof Error ? e.message : String(e)} Save again to finish.`);
    }
  };

  const remove = async () => {
    if (!original || !window.confirm(`Delete ${fmtMonth(draft.month)} with all its balances, income and expenses? You can restore them from Notion's trash.`)) return;
    setError(null);
    try { await controller.deleteSnapshot(original); onClose(); } catch (e) { setPartlySaved(true); setError(`Not everything was deleted. ${e instanceof Error ? e.message : String(e)} Close this window and delete the month again.`); }
  };

  const changeAccount = (key: string, change: Partial<DraftAccount>) => setDraft((d) => ({ ...d, accounts: d.accounts.map((a) => (a.key === key ? { ...a, ...change } : a)) }));
  const changeItem = (list: CashList, key: string, change: Partial<DraftCashItem>) => setDraft((d) => ({ ...d, [list]: d[list].map((item) => (item.key === key ? { ...item, ...change } : item)) }));
  const removeRow = (list: CashList | 'accounts', row: { key: string; id: string | null }) => setDraft((d) => ({ ...d, [list]: d[list].filter((r) => r.key !== row.key), removedIds: row.id ? [...d.removedIds, row.id] : d.removedIds }));

  const cashSection = (list: CashList, title: string, categories: string[]) => (
    <section className="editor-section">
      <h3>{title}<span>{fmtExact(sum(draft[list].map((item) => draftAmount(item.amount) ?? 0)))}</span></h3>
      {draft[list].map((item) => (
        <div key={item.key} className="editor-row cash">
          <OptionSelect label="Category" value={item.category} options={categories} onChange={(category) => changeItem(list, item.key, { category })} />
          <input aria-label="Name" placeholder="Name" value={item.name} maxLength={MAX_TEXT} onChange={(e) => changeItem(list, item.key, { name: e.target.value })} />
          <input className="wide" aria-label={`Note, ${item.name}`} placeholder="Note" value={item.note} maxLength={MAX_TEXT} onChange={(e) => changeItem(list, item.key, { note: e.target.value })} />
          <AmountInput label={`Amount, ${item.name}`} value={item.amount} placeholder="0.00" onChange={(amount) => changeItem(list, item.key, { amount })} />
          <button type="button" className="row-btn" aria-label={`Remove ${item.name}`} title="Remove" onClick={() => removeRow(list, item)}><Trash2 className="size-4" /></button>
        </div>
      ))}
      <button type="button" className="text-btn" onClick={() => setDraft((d) => ({ ...d, [list]: [...d[list], emptyCashItem()] }))}><Plus className="size-4" />Add</button>
    </section>
  );

  return (
    <dialog ref={dialog} className="editor" aria-labelledby="editor-title" onCancel={(e) => { e.preventDefault(); close(); }}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="editor-head">
          <h2 id="editor-title">{original ? `Edit ${fmtMonth(initial.month)}` : 'New month'}</h2>
          <label className="field">Month<select value={draft.month} disabled={busy} onChange={(e) => setDraft((d) => ({ ...d, month: e.target.value }))}>{freeMonths(initial, snapshots).map((month) => <option key={month} value={month}>{fmtMonth(month)}</option>)}</select></label>
        </div>

        <div className="editor-body"><fieldset disabled={busy}>
          <section className="editor-section">
            <h3>Balances on the last day<span>{fmtExact(summary.total)}</span></h3>
            {!original?.accounts.length && <p className="muted small">Accounts left without an amount are not saved.</p>}
            {draft.accounts.map((account) => {
              const amount = draftAmount(account.amount);
              const balance = balanceBefore(account, before);
              return (
                <div key={account.key} className="editor-row">
                  <OptionSelect label="Bank" value={account.bank} options={options.banks} onChange={(bank) => changeAccount(account.key, { bank })} />
                  <input aria-label="Account name" placeholder="Account" value={account.name} maxLength={MAX_TEXT} onChange={(e) => changeAccount(account.key, { name: e.target.value })} />
                  <AmountInput label={`Balance, ${account.name}`} value={account.amount} placeholder={balance === null ? '0.00' : String(balance)} onChange={(next) => changeAccount(account.key, { amount: next })} />
                  <span className="editor-change small">{balance !== null && amount !== null && <Change value={amount - balance} />}</span>
                  <button type="button" className="row-btn" aria-label={`Remove ${account.name}`} title="Remove" onClick={() => removeRow('accounts', account)}><Trash2 className="size-4" /></button>
                </div>
              );
            })}
            <button type="button" className="text-btn" onClick={() => setDraft((d) => ({ ...d, accounts: [...d.accounts, emptyAccount()] }))}><Plus className="size-4" />Add</button>
          </section>
          {cashSection('income', 'Income', options.incomeCategories)}
          {cashSection('expenses', 'Expenses', options.expenseCategories)}
        </fieldset></div>

        {error && <div className="error editor-error" role="alert">{error}</div>}
        <div className="editor-foot">
          <div className="editor-total">
            <b>Income − expenses: {fmtExact(summary.net)}</b>
            {summary.mismatch !== null && <span className="small">{summary.mismatch === 0 ? <span className="up">Matches the change in balances</span> : <span className="down">Balances changed by {fmtExact(summary.change!)}, a difference of {fmtExact(Math.abs(summary.mismatch))}</span>}</span>}
          </div>
          {original && <button type="button" className="text-btn danger" disabled={busy} onClick={() => void remove()}><Trash2 className="size-4" />Delete</button>}
          <button type="button" className="text-btn" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" className="primary-btn" disabled={busy}>{busy ? <><Loader2 className="size-4 animate-spin" />{controller.loading}</> : 'Save to Notion'}</button>
        </div>
      </form>
    </dialog>
  );
}
