import { Chart } from '@merlin/ui';
import { COST_TOTALS } from '../../../../data/batch-simulation.ts';
import { siteHref } from '../../../../data/site';
import { useReveal } from '../reveal';

/* The bars compare the modelled automatic route with live-only inference.
   The reveal plays once; reduced motion shows the final pose. */

const SAVING = COST_TOTALS.savingVsLive;
const KEPT = 1 - SAVING;

export function CostCut() {
  const { ref: figure, phase } = useReveal<HTMLDivElement>();
  const savingPercent = Math.round(SAVING * 100);

  return (
    <Chart
      id="cost-cut"
      label={`In the cost model example, automatic routing costs approximately ${String(savingPercent)}% less than live-only inference.`}
      series={[
        { label: 'Live only', series: 1 },
        { label: 'Merlin auto', series: 2 },
        { label: 'Estimated savings', series: 3 },
      ]}
      framed={false}
      className="cost-cut-chart"
      footer={<p className="cost-cut__note"><a href={siteHref('/runtime/routing/#cost-results')}>See routing and cost worked through</a></p>}
    >
      <div ref={figure} className="cost-cut" data-phase={phase}>
        <p className="cost-cut__claim">
          <span className="cost-cut__num">−{savingPercent}%</span>
          <span className="cost-cut__label">estimated token costs</span>
        </p>
        <div className="cost-cut__plot">
          <span className="cost-cut__track">
            <span className="chart-bar chart-bar--1 cost-cut__fill cost-cut__fill--live" data-chart-mark="" />
          </span>
          <span className="cost-cut__track">
            <span className="chart-bar chart-bar--2 cost-cut__fill cost-cut__fill--auto" data-chart-mark="" style={{ inlineSize: `${String(KEPT * 100)}%` }} />
            <span className="chart-bar chart-bar--3 cost-cut__cut" data-chart-mark="" style={{ inlineSize: `calc(${String(SAVING * 100)}% - var(--space-2))` }} />
          </span>
        </div>
      </div>
    </Chart>
  );
}
