import { Fragment } from 'react';
import { ChevronRight, ExternalLink } from 'lucide-react';
import type { CashItem } from '../types/savings';
import { fmtExact, fmtMonth, fmtPct, fmtSigned, fmtZl } from '../lib/format';
import type { BalanceMonth } from '../lib/months';
import { nameKey, shortAccountName } from '../lib/names';
import { parseNoteParts } from '../lib/note';
import { accountKey, accountTotals, bankTotals, categoryTotals } from '../lib/stats';

export function Change({ value }: { value: number | null }) {
  if (value === null) return <>—</>;
  return <span className={Math.round(value) > 0 ? 'up' : Math.round(value) < 0 ? 'down' : ''}>{fmtSigned(value)}</span>;
}

export function AccountsTable({ current, previous, bankColor }: { current: BalanceMonth; previous: BalanceMonth | null; bankColor: (bank: string) => string }) {
  const accountsBefore = previous && accountTotals(previous.accounts);
  const banksBefore = previous && new Map(bankTotals(previous.accounts).map((b) => [b.bank, b.total]));
  const banks = bankTotals(current.accounts);
  const closed = previous ? bankTotals(previous.accounts).filter((b) => !banks.some((now) => now.bank === b.bank)) : [];
  const share = (amount: number) => current.total ? fmtPct(amount / current.total) : '—';
  return (
    <div className="scroll">
      <table>
        <thead><tr><th>Account</th><th className="num">Amount</th><th className="num">Share</th>{previous && <th className="num">Since {fmtMonth(previous.month)}</th>}</tr></thead>
        <tbody>
          {banks.map(({ bank, accounts, total }) => (
            <Fragment key={bank}>
              <tr className="em"><td><i className="swatch" style={{ background: bankColor(bank) }} />{bank}</td><td className="num">{fmtExact(total)}</td><td className="num">{share(total)}</td>{banksBefore && <td className="num">{fmtSigned(total - (banksBefore.get(bank) ?? 0))}</td>}</tr>
              {[...accounts].sort((a, b) => b.amount! - a.amount!).map((account) => <tr key={account.id}><td className="sub-item"><a href={account.url} target="_blank" rel="noreferrer">{shortAccountName(bank, account.name)}</a></td><td className="num">{fmtExact(account.amount!)}</td><td className="num muted">{share(account.amount!)}</td>{accountsBefore && <td className="num muted">{fmtSigned(account.amount! - (accountsBefore.get(accountKey(bank, account.name)) ?? 0))}</td>}</tr>)}
            </Fragment>
          ))}
          {closed.map(({ bank, total }) => <tr key={bank}><td className="muted"><i className="swatch" style={{ background: bankColor(bank) }} />{bank}, no longer listed</td><td className="num muted">—</td><td className="num muted">—</td><td className="num muted">{fmtSigned(-total)}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}

// A small-spending row is named after its category, so listing it under the category would only repeat the name.
const isSummaryRow = (item: CashItem, category: string) => nameKey(item.name) === nameKey(category);

function Note({ note }: { note: string }) {
  const parts = parseNoteParts(note);
  if (!parts) return <p className="note">{note}</p>;
  return <ul className="note parts">{parts.map((part, i) => <li key={i}><span>{part.label}{part.detail && <small> {part.detail}</small>}</span><span className="amount">{fmtExact(part.amount)}</span></li>)}</ul>;
}

function NotionLink({ item }: { item: CashItem }) {
  return <a className="notion-link" href={item.url} target="_blank" rel="noreferrer" aria-label={`Open ${item.name} in Notion`} title="Open in Notion"><ExternalLink className="size-3.5" /></a>;
}

export interface Baseline {
  label: string;
  amounts: Map<string, number>;
}

export function CategoryBreakdown({ items, baseline, color }: { items: CashItem[]; baseline: Baseline | null; color: string }) {
  if (!items.length) return <p className="muted small">Nothing listed for this month.</p>;
  const listed = categoryTotals(items);
  const absent = [...(baseline?.amounts ?? [])].filter(([category]) => !listed.some((c) => c.category === category)).sort((a, b) => b[1] - a[1]).map(([category]) => ({ category, items: [], total: 0 }));
  const categories = [...listed, ...absent];
  const longest = Math.max(...categories.map((c) => Math.max(c.total, baseline?.amounts.get(c.category) ?? 0)), 1);
  const width = (amount: number) => `${(amount / longest) * 100}%`;
  return (
    <div className="breakdown">
      {baseline && <div className="legend"><i />{baseline.label}</div>}
      {categories.map(({ category, items: rows, total }) => {
        const usual = baseline ? baseline.amounts.get(category) ?? 0 : undefined;
        const summaryItem = rows.length === 1 && isSummaryRow(rows[0]!, category) ? rows[0]! : null;
        const expandable = rows.length > 0 && (!summaryItem || Boolean(summaryItem.note));
        const row = (
          <>
            <span className="category">{category || 'No category'}{expandable && <ChevronRight className="chevron size-4" />}</span>
            {usual !== undefined && <span className="versus">{fmtSigned(total - usual)}</span>}
            <span className="total">{fmtZl(total)}{summaryItem && <NotionLink item={summaryItem} />}</span>
            <span className="track">{total > 0 && <i className="fill" style={{ width: width(total), background: color }} />}{usual !== undefined && <i className="usual" style={{ left: width(usual) }} />}</span>
          </>
        );
        if (!expandable) return <div key={category} className={rows.length ? 'category-row' : 'category-row absent'}>{row}</div>;
        return (
          <details key={category}>
            <summary>{row}</summary>
            <div className="items">{rows.map((item) => (
              <div key={item.id} className="item">
                {!summaryItem && <div className="item-head"><span>{item.name}</span><span className="amount">{item.amount === null ? '—' : fmtExact(item.amount)}<NotionLink item={item} /></span></div>}
                {item.note && <Note note={item.note} />}
              </div>
            ))}</div>
          </details>
        );
      })}
    </div>
  );
}
