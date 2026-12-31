import type { ChartConfiguration, Plugin, Scale, TooltipItem } from 'chart.js';
import { useChart } from '../hooks/useChart';
import { fmtAxis, fmtCompact, fmtExact, fmtMonth, fmtSigned, fmtZl } from '../lib/format';
import type { BalanceMonth, CashFlowMonth, GainMonth } from '../lib/months';
import type { Trend } from '../lib/stats';
import type { Account } from '../types/savings';

export interface ChartColors {
  ink: string;
  muted: string;
  line: string;
  panel: string;
  accent: string;
  bad: string;
  series: string[];
}

const SERIES_COUNT = 8;

function cssColor(name: string): string {
  const probe = document.createElement('span');
  probe.style.color = `var(${name})`;
  document.body.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

export function readChartColors(): ChartColors {
  return { ink: cssColor('--ink'), muted: cssColor('--muted'), line: cssColor('--line'), panel: cssColor('--panel'), accent: cssColor('--accent'), bad: cssColor('--bad'), series: Array.from({ length: SERIES_COUNT }, (_, i) => cssColor(`--series-${i + 1}`)) };
}

function alpha(color: string, a: number): string {
  const m = color.match(/\d+(\.\d+)?/g);
  return m && m.length >= 3 ? `rgba(${m[0]},${m[1]},${m[2]},${a})` : color;
}

// Printed only while the bars are wide enough for the labels not to touch.
const MIN_LABELLED_BAR_SLOT = 44;

const barValues = (c: ChartColors): Plugin => ({
  id: 'bar-values',
  afterDatasetsDraw: (chart) => {
    const index = chart.data.datasets.findIndex((d) => d.type === 'bar');
    const values = chart.data.datasets[index]?.data as number[];
    if (chart.chartArea.width / values.length < MIN_LABELLED_BAR_SLOT) return;
    const { ctx } = chart;
    ctx.save();
    ctx.fillStyle = c.ink;
    ctx.font = '700 12px Manrope, system-ui, sans-serif';
    ctx.textAlign = 'center';
    // An outline in the panel color keeps a label readable where the average line runs through it.
    ctx.strokeStyle = c.panel;
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    chart.getDatasetMeta(index).data.forEach((bar, i) => { const below = values[i]! < 0; ctx.textBaseline = below ? 'top' : 'bottom'; const y = bar.y + (below ? 5 : -5); ctx.strokeText(fmtCompact(values[i]!), bar.x, y); ctx.fillText(fmtCompact(values[i]!), bar.x, y); });
    ctx.restore();
  },
});

const baseOptions = { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index' as const, intersect: false } };
const xScale = (c: ChartColors, extra: object = {}) => ({ ticks: { color: c.muted, maxRotation: 0, autoSkip: true }, grid: { display: false }, border: { color: c.line }, ...extra });
const yScale = (c: ChartColors, extra: object = {}) => ({ ticks: { color: c.muted, callback: (v: string | number) => fmtAxis(Number(v)), maxTicksLimit: 6 }, grid: { color: c.line }, border: { display: false }, ...extra });

const monthAxis = (c: ChartColors, extra: object = {}) => xScale(c, { ...extra, ticks: { color: c.muted, maxRotation: 0, callback: function (this: Scale, v: string | number) { return fmtMonth(this.getLabelForValue(Number(v))).replace(' 20', ' '); } } });
const monthTitle = (items: TooltipItem<'line' | 'bar'>[]) => items[0] ? fmtMonth(items[0].label) : '';

export function BalanceChart({ months, colors: c }: { months: BalanceMonth[]; colors: ChartColors }) {
  const ref = useChart(() => ({
    type: 'line',
    data: { labels: months.map((m) => m.month), datasets: [{ label: 'Total', data: months.map((m) => m.total), borderColor: c.accent, backgroundColor: alpha(c.accent, 0.1), fill: 'start', borderWidth: 2, pointRadius: 5, pointHoverRadius: 7, pointBackgroundColor: c.accent, pointBorderColor: c.panel, pointBorderWidth: 2 }] },
    options: {
      ...baseOptions,
      plugins: { legend: { display: false }, tooltip: { padding: 10, displayColors: false, callbacks: { title: monthTitle, label: (item: TooltipItem<'line'>) => fmtExact(item.parsed.y ?? 0), afterLabel: (item: TooltipItem<'line'>) => { const previous = months[item.dataIndex - 1]; return previous ? `${fmtSigned(months[item.dataIndex]!.total - previous.total)} since ${fmtMonth(previous.month)}` : ''; } } } },
      scales: { x: monthAxis(c, { offset: true }), y: yScale(c, months.length < 2 || months.some((m) => m.total <= 0) ? { beginAtZero: true } : { grace: '8%' }) },
    },
  } as ChartConfiguration), [months, c]);
  return <div className="chart"><canvas ref={ref} role="img" aria-label="Total savings at the end of each month" /></div>;
}

const MIN_TREND_LABEL_GAP = 44;
const isMarked = (trend: Trend, index: number) => index > 0 && trend.points[index]!.month.endsWith('-12');

// Labels go from the end backwards, so the last year always has one and the others give way when there is no room.
const trendValues = (trend: Trend, c: ChartColors): Plugin => ({
  id: 'trend-values',
  afterDatasetsDraw: (chart) => {
    const { ctx } = chart;
    const start = chart.data.labels!.length - trend.points.length;
    const points = chart.getDatasetMeta(1).data;
    let labelledFrom = Infinity;
    ctx.save();
    ctx.fillStyle = c.ink;
    ctx.strokeStyle = c.panel;
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.font = '700 12px Manrope, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    for (let i = trend.points.length - 1; i > 0; i--) {
      const { x, y } = points[start + i]!;
      if (!isMarked(trend, i) || labelledFrom - x < MIN_TREND_LABEL_GAP) continue;
      const text = fmtCompact(trend.points[i]!.total);
      ctx.strokeText(text, x + 4, y - 9);
      ctx.fillText(text, x + 4, y - 9);
      labelledFrom = x;
    }
    ctx.restore();
  },
});

// The trend starts where the selected months end; balances known after that are drawn too, to compare them with it.
export function TrendChart({ months, laterMonths, trend, colors: c }: { months: BalanceMonth[]; laterMonths: BalanceMonth[]; trend: Trend; colors: ChartColors }) {
  const ref = useChart(() => {
    const known = months.length;
    const beforeTrend = months.slice(1);
    const all = [...months, ...trend.points.slice(1)];
    const later = new Map(laterMonths.map((m) => [m.month, m.total]));
    const actual = [...months.map((m) => m.total), ...trend.points.slice(1).map((p) => later.get(p.month) ?? null)];
    return {
      type: 'line',
      data: { labels: all.map((m) => m.month), datasets: [
        { label: 'Actual', data: actual, borderColor: c.accent, backgroundColor: alpha(c.accent, 0.1), fill: 'start', borderWidth: 2, pointRadius: 0, pointHoverRadius: 6, pointBackgroundColor: c.accent, pointBorderColor: c.panel },
        { label: `Trend (${fmtSigned(trend.gainPerMonth)} a month)`, data: [...beforeTrend.map(() => null), ...trend.points.map((p) => p.total)], borderColor: c.ink, backgroundColor: c.ink, borderWidth: 1.5, borderDash: [6, 4], pointRadius: [...beforeTrend.map(() => 0), ...trend.points.map((_, i) => (isMarked(trend, i) ? 5 : 0))], pointHoverRadius: 6, pointBorderWidth: 2, pointBackgroundColor: c.ink, pointBorderColor: c.panel },
      ] },
      plugins: [trendValues(trend, c)],
      options: {
        ...baseOptions,
        plugins: {
          legend: { align: 'start', onClick: () => undefined, labels: { color: c.muted, boxWidth: 18, boxHeight: 0 } },
          tooltip: { padding: 10, displayColors: false, filter: (item: TooltipItem<'line'>) => item.datasetIndex === 0 ? actual[item.dataIndex] !== null : item.dataIndex >= known, callbacks: { title: monthTitle, label: (item: TooltipItem<'line'>) => item.datasetIndex === 0 ? fmtExact(item.parsed.y ?? 0) : `Trend: about ${fmtZl(item.parsed.y ?? 0)}` } },
        },
        scales: { x: monthAxis(c, { offset: true }), y: yScale(c, [...all, ...laterMonths].some((m) => m.total <= 0) ? { beginAtZero: true } : { grace: '8%' }) },
      },
    } as ChartConfiguration;
  }, [months, laterMonths, trend, c]);
  return <div className="chart fill"><canvas ref={ref} role="img" aria-label="Total savings continued with the trend" /></div>;
}

export function CashFlowChart({ months, colors: c }: { months: CashFlowMonth[]; colors: ChartColors }) {
  const bars = (label: string, value: (m: CashFlowMonth) => number, color: string) => ({ label, data: months.map(value), backgroundColor: color, borderColor: c.panel, borderWidth: { left: 1, right: 1 }, borderRadius: 4, maxBarThickness: 32 });
  const ref = useChart(() => ({
    type: 'bar',
    data: { labels: months.map((m) => m.month), datasets: [bars('Income', (m) => m.income, c.series[0]!), bars('Expenses', (m) => m.expenses, c.series[1]!)] },
    options: {
      ...baseOptions,
      plugins: { legend: { align: 'start', labels: { color: c.muted, boxWidth: 10, boxHeight: 10, padding: 14 } }, tooltip: { padding: 10, callbacks: { title: monthTitle, label: (item: TooltipItem<'bar'>) => ` ${item.dataset.label}: ${fmtExact(item.parsed.y ?? 0)}`, footer: (items: TooltipItem<'bar'>[]) => { const m = items[0] && months[items[0].dataIndex]; return m ? `Left: ${fmtSigned(m.income - m.expenses)}` : ''; } } } },
      scales: { x: monthAxis(c), y: yScale(c, { beginAtZero: true }) },
    },
  } as ChartConfiguration), [months, c]);
  return <div className="chart fill"><canvas ref={ref} role="img" aria-label="Income and expenses in each month" /></div>;
}

export interface Series {
  name: string;
  color: string;
  value: (accounts: Account[]) => number;
}

export function CompositionChart({ months, series, colors: c }: { months: BalanceMonth[]; series: Series[]; colors: ChartColors }) {
  // A slightly overdrawn card would add a whole empty step below zero without being visible itself; the tooltip still lists it.
  const values = months.flatMap((m) => series.map((s) => s.value(m.accounts)));
  const overdraftIsVisible = Math.min(...values) < -0.02 * Math.max(...values);
  const ref = useChart(() => ({
    type: 'bar',
    data: { labels: months.map((m) => m.month), datasets: series.map((s) => ({ label: s.name, data: months.map((m) => s.value(m.accounts) || null), backgroundColor: s.color, borderColor: c.panel, borderWidth: { top: 2 }, borderSkipped: false, maxBarThickness: 24, stack: 'total' })) },
    options: {
      ...baseOptions,
      plugins: {
        legend: { align: 'start', labels: { color: c.muted, boxWidth: 10, boxHeight: 10, padding: 14 } },
        tooltip: { padding: 10, itemSort: (a: TooltipItem<'bar'>, b: TooltipItem<'bar'>) => (b.parsed.y ?? 0) - (a.parsed.y ?? 0), filter: (item: TooltipItem<'bar'>) => item.parsed.y !== null && !Number.isNaN(item.parsed.y), callbacks: { title: monthTitle, label: (item: TooltipItem<'bar'>) => ` ${item.dataset.label}: ${fmtExact(item.parsed.y ?? 0)}`, footer: (items: TooltipItem<'bar'>[]) => `Total: ${fmtExact(items.reduce((total, item) => total + (item.parsed.y ?? 0), 0))}` } },
      },
      scales: { x: monthAxis(c, { stacked: true }), y: yScale(c, { stacked: true, beginAtZero: true, ...(overdraftIsVisible ? {} : { min: 0 }) }) },
    },
  } as ChartConfiguration), [months, series, c]);
  return <div className="chart"><canvas ref={ref} role="img" aria-label="How savings were split at the end of each month" /></div>;
}

export function MonthlyGainChart({ months, average, selected, onSelect, colors: c }: { months: GainMonth[]; average: number; selected: string | null; onSelect: (month: string) => void; colors: ChartColors }) {
  const ref = useChart(() => ({
    type: 'bar',
    data: { labels: months.map((m) => m.month), datasets: [
      { type: 'line', label: `Average (${fmtSigned(average)})`, data: months.map(() => average), borderColor: c.muted, backgroundColor: c.muted, borderWidth: 1.5, borderDash: [6, 4], pointRadius: 0, pointHoverRadius: 0, order: 0 },
      { type: 'bar', label: 'Gain', data: months.map((m) => m.gain), backgroundColor: months.map((m) => alpha(m.gain < 0 ? c.bad : c.accent, selected === null || selected === m.month ? 1 : 0.45)), borderRadius: 4, maxBarThickness: 48, order: 1 },
    ] },
    plugins: [barValues(c)],
    options: {
      ...baseOptions,
      layout: { padding: { top: 8 } },
      onClick: (_: unknown, items: { index: number }[]) => { const month = items[0] && months[items[0].index]; if (month) onSelect(month.month); },
      plugins: { legend: { align: 'end', onClick: () => undefined, labels: { color: c.muted, boxWidth: 18, boxHeight: 0, filter: (item: { text: string }) => item.text.startsWith('Average') } }, tooltip: { padding: 10, displayColors: false, filter: (item: TooltipItem<'bar'>) => item.dataset.type === 'bar', callbacks: { title: (items: TooltipItem<'bar'>[]) => items[0] ? fmtMonth(items[0].label) : '', label: (item: TooltipItem<'bar'>) => fmtSigned(item.parsed.y ?? 0), afterLabel: (item: TooltipItem<'bar'>) => { const m = months[item.dataIndex]!; return m.previousGain === null ? '' : `${fmtSigned(m.gain - m.previousGain)} vs the month before`; } } } },
      scales: { x: monthAxis(c), y: yScale(c, { beginAtZero: true, grace: '8%' }) },
    },
  } as ChartConfiguration), [months, average, selected, onSelect, c]);
  return <div className={`chart ${selected === null ? '' : 'selectable'}`}><canvas ref={ref} role="img" aria-label="Gain in each month" /></div>;
}
