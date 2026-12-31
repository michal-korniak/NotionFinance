import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, LogOut, Moon, Pencil, Plus, RefreshCw, Sun } from 'lucide-react';
import type { CashItem, Snapshot } from '../types/savings';
import type { SavingsController } from '../hooks/useSavings';
import type { Theme } from '../hooks/useTheme';
import { usePref } from '../hooks/usePref';
import { fmtDate, fmtExact, fmtMonth, fmtSigned, fmtZl, plural } from '../lib/format';
import { editDraft, newDraft, type SnapshotDraft } from '../lib/draft';
import { hasBalance, hasCashFlow, hasGain, inPeriod, isEmptyMonth, isNextMonth, toMonths, type CashFlowMonth, type GainMonth, type Month, type PeriodKey } from '../lib/months';
import type { FinanceImport } from '../lib/notion/notionFinance';
import { average, categoryTotals, projectTrend, sum, sumAmounts } from '../lib/stats';
import { BalanceChart, CashFlowChart, CompositionChart, MonthlyGainChart, readChartColors, TrendChart, type ChartColors, type Series } from './charts';
import { SnapshotEditor } from './SnapshotEditor';
import { AccountsTable, CategoryBreakdown, type Baseline, Change } from './tables';

interface DashboardProps {
  controller: SavingsController;
  theme: Theme;
  onToggleTheme: () => void;
}

const TREND_YEARS = [1, 2, 3, 4, 5];
const NO_SNAPSHOTS: Snapshot[] = [];

function Kpi({ label, value, children }: { label: string; value: ReactNode; children?: ReactNode }) {
  return <div className="kpi"><div className="label">{label}</div><div className="value">{value}</div><div className="sub">{children ?? ' '}</div></div>;
}

function Panel({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return <section className="panel"><div className="panel-head"><h2>{title}</h2>{hint && <span className="muted small">{hint}</span>}</div>{children}</section>;
}

function Finding({ latest, average, averageOver }: { latest: GainMonth | null; average: number; averageOver: number }) {
  if (!latest) return <p className="finding">No monthly gain yet. It needs the income and expenses of a month, or balances from two months in a row.</p>;
  const difference = latest.previousGain === null ? null : latest.gain - latest.previousGain;
  return (
    <p className="finding">
      In {fmtMonth(latest.month)} your money {latest.gain >= 0 ? 'grew' : 'shrank'} by <b>{fmtZl(Math.abs(latest.gain))}</b>{difference !== null && <>, <b>{fmtZl(Math.abs(difference))}</b> {difference >= 0 ? 'more' : 'less'} than the month before</>}.
      {hasCashFlow(latest) && <> <b>{fmtZl(latest.income)}</b> came in and <b>{fmtZl(latest.expenses)}</b> went out.</>}
      {averageOver > 1 && <> An average month brings <b>{fmtSigned(average)}</b>.</>}
    </p>
  );
}

function Warnings({ months, data }: { months: Month[]; data: FinanceImport }) {
  const mismatched = months.filter((m) => m.mismatch !== null);
  const incomplete = months.map((m) => ({ m, rows: [...m.snapshot.accounts, ...m.snapshot.income, ...m.snapshot.expenses].filter((row) => row.amount === null).map((row) => row.name || 'Untitled') })).filter(({ rows }) => rows.length);
  if (!mismatched.length && !incomplete.length && !data.unlinkedRows.length && !data.undatedSnapshots.length) return null;
  const link = (m: Month) => <a href={m.snapshot.url} target="_blank" rel="noreferrer">{fmtMonth(m.month)}</a>;
  return (
    <div className="warning" role="status">
      <b>Worth checking in Notion</b>
      <ul>
        {mismatched.map((m) => <li key={m.snapshot.id}>{link(m)}: balances changed by {fmtExact(m.gain!)}, but income minus expenses is {fmtExact(m.income! - m.expenses!)}, a difference of {fmtExact(Math.abs(m.mismatch!))}. The gain shown here is the change in balances.</li>)}
        {incomplete.map(({ m, rows }) => <li key={`${m.snapshot.id}-incomplete`}>{link(m)}: no amount for {rows.join(', ')}.</li>)}
        {data.unlinkedRows.length > 0 && <li>Rows not linked to a month, left out here: {data.unlinkedRows.join(', ')}.</li>}
        {data.undatedSnapshots.length > 0 && <li>Months without a date, left out here: {data.undatedSnapshots.join(', ')}.</li>}
      </ul>
    </div>
  );
}

function averageByCategory(months: CashFlowMonth[], items: (m: Month) => CashItem[]): Map<string, number> | null {
  if (months.length < 2) return null;
  const categories = [...new Set(months.flatMap((m) => items(m).map((item) => item.category)))];
  return new Map(categories.map((category) => [category, average(months.map((m) => sumAmounts(items(m).filter((item) => item.category === category))))]));
}

export function Dashboard({ controller, theme, onToggleTheme }: DashboardProps) {
  const { data, loading, error, refresh, disconnect } = controller;
  const snapshots = data?.snapshots ?? NO_SNAPSHOTS;
  const [periodPref, setPeriod] = usePref<string>('period', 'all');
  const [customFrom, setCustomFrom] = usePref<string>('period-from', '');
  const [customTo, setCustomTo] = usePref<string>('period-to', '');
  const [comparison, setComparison] = usePref<string>('compare-with', 'previous');
  const [trendYearsPref, setTrendYears] = usePref<string>('trend-years', '1');
  const [detailMonth, setDetailMonth] = useState<string | null>(null);
  const [editing, setEditing] = useState<SnapshotDraft | null>(null);
  const [colors, setColors] = useState<ChartColors>(readChartColors);

  // The theme class is toggled in an effect of the parent, which runs after this component's effects; waiting a frame reads the new colors.
  useEffect(() => { const id = requestAnimationFrame(() => setColors(readChartColors())); return () => cancelAnimationFrame(id); }, [theme]);

  // In order of first appearance, so a bank keeps its color whatever period is selected.
  const banks = useMemo(() => [...new Set(snapshots.flatMap((s) => s.accounts.map((a) => a.bank)))], [snapshots]);
  const bankColor = (bank: string) => colors.series[banks.indexOf(bank)] ?? colors.muted;
  const allMonths = useMemo(() => toMonths(snapshots), [snapshots]);
  const years = [...new Set(allMonths.filter((m) => !isEmptyMonth(m)).map((m) => m.month.slice(0, 4)))].reverse();
  const periodOptions: [string, string][] = [['all', 'All time'], ['last3', 'Last 3 months'], ['last6', 'Last 6 months'], ['last12', 'Last 12 months'], ...years.map((y): [string, string] => [`y${y}`, y]), ['custom', 'Custom']];
  const period = (periodOptions.some(([key]) => key === periodPref) ? periodPref : 'all') as PeriodKey;

  const selectableMonths = allMonths.map((m) => m.month);
  const from = selectableMonths.includes(customFrom) ? customFrom : selectableMonths[0] ?? '';
  const to = selectableMonths.includes(customTo) ? customTo : selectableMonths.at(-1) ?? '';
  const changeFrom = (month: string) => { setCustomFrom(month); if (month > to) setCustomTo(month); };
  const changeTo = (month: string) => { setCustomTo(month); if (month < from) setCustomFrom(month); };

  const view = useMemo(() => {
    const months = inPeriod(allMonths, period, { from, to });
    const gains = months.filter(hasGain);
    const balances = months.filter(hasBalance);
    const cashFlows = months.filter(hasCashFlow);
    const averageGain = average(gains.map((m) => m.gain));
    const last = balances.at(-1) ?? null;
    const income = sum(cashFlows.map((m) => m.income));
    return {
      months, gains, balances, cashFlows, averageGain, last, income,
      expenses: sum(cashFlows.map((m) => m.expenses)),
      latest: gains.at(-1) ?? null,
      previousBalance: allMonths.filter(hasBalance).filter((m) => last && m.month < last.month).at(-1) ?? null,
      incomeAverages: averageByCategory(cashFlows, (m) => m.snapshot.income),
      expenseAverages: averageByCategory(cashFlows, (m) => m.snapshot.expenses),
    };
  }, [allMonths, period, from, to]);

  const series = useMemo<Series[]>(() => banks.map((name, i) => ({ name, color: colors.series[i] ?? colors.muted, value: (accounts) => sumAmounts(accounts.filter((a) => a.bank === name)) })), [banks, colors]);

  const { last, latest } = view;
  const trendYears = TREND_YEARS.find((years) => String(years) === trendYearsPref) ?? 1;
  const canProject = view.gains.length > 1 && last !== null;
  const laterMonths = useMemo(() => last ? allMonths.filter(hasBalance).filter((m) => m.month > last.month) : [], [allMonths, last]);
  const trend = useMemo(() => canProject && last ? projectTrend(last.month, last.total, view.averageGain, trendYears) : null, [canProject, last, view.averageGain, trendYears]);
  const detail = view.cashFlows.find((m) => m.month === detailMonth) ?? view.cashFlows.at(-1) ?? null;
  const detailIndex = detail ? view.cashFlows.indexOf(detail) : -1;
  const older = view.cashFlows[detailIndex - 1];
  const newer = view.cashFlows[detailIndex + 1];
  const monthBefore = detail && allMonths[allMonths.indexOf(detail) - 1];
  const baseline = (averages: Map<string, number> | null, items: (m: Month) => CashItem[]): Baseline | null => {
    if (comparison === 'average') return averages && { label: 'monthly average', amounts: averages };
    return monthBefore && hasCashFlow(monthBefore) && isNextMonth(monthBefore.month, detail.month) ? { label: fmtMonth(monthBefore.month), amounts: new Map(categoryTotals(items(monthBefore)).map((c) => [c.category, c.total])) } : null;
  };

  const edit = (snapshot: Snapshot) => setEditing(editDraft(snapshot, snapshots));

  return (
    <>
      <header className="hero">
        <div className="wrap hero-grid">
          <div>
            <h1>NotionFinance</h1>
            {loading && !snapshots.length ? <p className="finding">{loading}</p> : <Finding latest={latest} average={view.averageGain} averageOver={view.gains.length} />}
          </div>
          <div className="hero-figure">
            <div className="hero-actions">
              <button type="button" className="icon-btn" onClick={() => void refresh()} disabled={loading !== null} aria-label="Refresh from Notion" title={loading ?? 'Refresh from Notion'}><RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} /></button>
              <button type="button" className="icon-btn" onClick={onToggleTheme} aria-label={theme === 'dark' ? 'Light theme' : 'Dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'}>{theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}</button>
              <button type="button" className="icon-btn" onClick={disconnect} aria-label="Disconnect from Notion" title="Disconnect from Notion"><LogOut className="size-4" /></button>
            </div>
            {latest && (
              <>
                <div className="hero-label">Gain in {fmtMonth(latest.month)}</div>
                <div className="hero-value">{fmtSigned(latest.gain)}</div>
                <div className="hero-sub">{latest.previousGain !== null ? <><Change value={latest.gain - latest.previousGain} /> vs the month before</> : latest.gainSource === 'cash-flow' ? 'income minus expenses' : ' '}</div>
              </>
            )}
            {last && <div className="hero-total">Total <b>{fmtZl(last.total)}</b> on {fmtDate(last.date)}</div>}
            <div className="hero-sub small">{loading ?? (data ? `Updated ${new Date(data.fetchedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · ${plural(allMonths.filter((m) => !isEmptyMonth(m)).length, 'month')} with data` : '')}</div>
          </div>
        </div>
        <div className="wrap toolbar">
          <label>Period<select value={period} onChange={(e) => setPeriod(e.target.value)}>{periodOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          {period === 'custom' && [{ label: 'From', value: from, change: changeFrom }, { label: 'To', value: to, change: changeTo }].map(({ label, value, change }) => <label key={label}>{label}<select value={value} onChange={(e) => change(e.target.value)}>{[...selectableMonths].reverse().map((month) => <option key={month} value={month}>{fmtMonth(month)}</option>)}</select></label>)}
          <button type="button" className="primary-btn add" disabled={loading !== null} onClick={() => setEditing(newDraft(snapshots))}><Plus className="size-4" />New month</button>
        </div>
      </header>

      <main className="wrap content">
        {error && <div className="error" role="alert">Could not load data from Notion. {error}</div>}
        {data && <Warnings months={allMonths} data={data} />}
        {latest && (
          <section className="kpis">
            <Kpi label="Average month" value={fmtSigned(view.averageGain)}>over {plural(view.gains.length, 'month')}</Kpi>
            {view.cashFlows.length > 0 && <Kpi label="Average income" value={fmtZl(view.income / view.cashFlows.length)}>over {plural(view.cashFlows.length, 'month')}</Kpi>}
            {view.cashFlows.length > 0 && <Kpi label="Average expenses" value={fmtZl(view.expenses / view.cashFlows.length)}>taxes included</Kpi>}
          </section>
        )}

        {view.gains.length > 0 && <Panel title="Gain month by month" hint={detail ? 'click a month to see its details' : undefined}><MonthlyGainChart months={view.gains} average={view.averageGain} selected={detail?.month ?? null} onSelect={setDetailMonth} colors={colors} /></Panel>}

        {detail && (
          <>
            <div className="section-head">
              <button type="button" className="row-btn" aria-label="Previous month" disabled={!older} onClick={() => older && setDetailMonth(older.month)}><ChevronLeft className="size-5" /></button>
              <h2>{fmtMonth(detail.month)}</h2>
              <button type="button" className="row-btn" aria-label="Next month" disabled={!newer} onClick={() => newer && setDetailMonth(newer.month)}><ChevronRight className="size-5" /></button>
              <span className="section-sum">{fmtZl(detail.income)} − {fmtZl(detail.expenses)} = <Change value={detail.income - detail.expenses} /></span>
              <span className="segmented" role="radiogroup" aria-label="Compare categories with">{[['previous', 'vs previous month'], ['average', 'vs average']].map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={comparison === key} className={comparison === key ? 'on' : ''} onClick={() => setComparison(key!)}>{label}</button>)}</span>
              <button type="button" className="text-btn" onClick={() => edit(detail.snapshot)}><Pencil className="size-4" />Edit</button>
            </div>
            <div className="grid2">
              <Panel title="Expenses" hint={<b className="panel-total">{fmtZl(detail.expenses)}</b>}><CategoryBreakdown key={detail.month} items={detail.snapshot.expenses} baseline={baseline(view.expenseAverages, (m) => m.snapshot.expenses)} color={colors.series[1]!} /></Panel>
              <div className="stack">
                <Panel title="Income" hint={<b className="panel-total">{fmtZl(detail.income)}</b>}><CategoryBreakdown key={detail.month} items={detail.snapshot.income} baseline={baseline(view.incomeAverages, (m) => m.snapshot.income)} color={colors.series[0]!} /></Panel>
                <Panel title="Income and expenses" hint="all months"><CashFlowChart months={view.cashFlows} colors={colors} /></Panel>
              </div>
            </div>
          </>
        )}

        {last && (
          <>
            <div className="section-head"><h2>Savings</h2><span className="section-sum">{fmtZl(last.total)} on {fmtDate(last.date)}</span></div>
            <div className="grid2">
              <Panel title="Savings over time" hint="on the last day of each month"><BalanceChart months={view.balances} colors={colors} /></Panel>
              <Panel title="Where the money is" hint="by bank"><CompositionChart months={view.balances} series={series} colors={colors} /></Panel>
            </div>
          </>
        )}

        <div className="grid2">
          {trend && <Panel title="Trend" hint={<span className="segmented" role="radiogroup" aria-label="Show the trend for">{TREND_YEARS.map((years) => <button key={years} type="button" role="radio" aria-checked={trendYears === years} aria-label={plural(years, 'year')} className={trendYears === years ? 'on' : ''} onClick={() => setTrendYears(String(years))}>{years}y</button>)}</span>}><TrendChart months={view.balances} laterMonths={laterMonths} trend={trend} colors={colors} /></Panel>}
          {last && <Panel title="Accounts" hint={`on ${fmtDate(last.date)}`}><AccountsTable current={last} previous={view.previousBalance} bankColor={bankColor} /></Panel>}
        </div>
      </main>
      {editing && data && <SnapshotEditor initial={editing} snapshots={snapshots} options={data.options} controller={controller} onClose={() => setEditing(null)} />}
    </>
  );
}
