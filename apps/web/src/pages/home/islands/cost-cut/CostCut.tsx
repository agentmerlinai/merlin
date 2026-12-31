import { Chart } from '@merlin/ui';
/* Best native Oxford calculator replay (generated single source, see
   wire-gap-best.ts); the JSON import keeps the 367K example corpus out. */
import wireGapBest from '../../../../data/wire-gap-best.json';
import { siteHref } from '../../../../data/site';
import { useReveal } from '../reveal';

/* The bars compare the best Oxford replay with live-only inference.
   The reveal plays once; reduced motion shows the final pose. */

const SAVING = wireGapBest.savingsVsLivePct / 100;
const KEPT = 1 - SAVING;

export function CostCut() {
  const { ref: figure, phase } = useReveal<HTMLDivElement>();
  const savingPercent = Math.round(SAVING * 100);

  return (
    <Chart
      id="cost-cut"
      label={`In the best Oxford calculator replay, Oxford routing costs approximately ${String(savingPercent)}% less than live-only inference.`}
      series={[
        { label: 'Live only', series: 1 },
        { label: 'Merlin auto', series: 2 },
        { label: 'Estimated savings', series: 3 },
      ]}
      framed={false}
      className="cost-cut-chart"
      footer={<p className="cost-cut__note"><a href={siteHref('/runtime/routing/#calculator')}>Try the Oxford calculator</a></p>}
    >
      <div ref={figure} className="cost-cut" data-phase={phase}>
        <p className="cost-cut__claim">
          <span className="cost-cut__num">−{savingPercent}%</span>
          <span className="cost-cut__label">Oxford token costs</span>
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
