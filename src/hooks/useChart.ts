import { useEffect, useRef, type DependencyList } from 'react';
import { Chart, registerables, type ChartConfiguration, type Plugin } from 'chart.js';

const LEGEND_GAP = 16;

// Chart.js has no option for the space between the legend and the plot, so the legend is made taller than its content.
const legendGap: Plugin = {
  id: 'legend-gap',
  beforeInit: (chart) => {
    const legend = chart.legend as unknown as { height: number; options: { display: boolean }; fit: () => void } | undefined;
    if (!legend) return;
    const fit = legend.fit.bind(legend);
    legend.fit = () => { fit(); if (legend.options.display) legend.height += LEGEND_GAP; };
  },
};

Chart.register(...registerables, legendGap);
Chart.defaults.font.family = 'Manrope, system-ui, sans-serif';
Chart.defaults.font.size = 12;
Chart.defaults.animation = false;
// A hand cursor wherever a tooltip appears, so it is clear the chart can be pointed at.
Chart.defaults.onHover = (event, elements) => { const canvas = event.native?.target; if (canvas instanceof HTMLCanvasElement) canvas.style.cursor = elements.length ? 'pointer' : 'default'; };

export function useChart(build: () => ChartConfiguration | null, deps: DependencyList) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const config = build();
    if (!canvas.current || !config) return;
    const chart = new Chart(canvas.current, config);
    return () => chart.destroy();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return canvas;
}
