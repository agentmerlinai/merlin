import { Chart } from '@merlin/ui';
import { siteHref } from '../../../../data/site';
import { useReveal } from '../reveal';

const bill = (name: string, series: number, usd: number) => ({ label: `${name} · $${usd.toFixed(2)}`, series, usd });

function CostPlot({ bills }: { bills: ReturnType<typeof bill>[] }) {
  const max = Math.max(...bills.map(item => item.usd));
  return (
    <div className="cost-cut__plot">
      {bills.map(({ series, usd }) => (
        <span className="cost-cut__track" key={series}>
          <span className={`chart-bar chart-bar--${series} cost-cut__fill`} data-chart-mark=""
            style={{ inlineSize: `${100 * usd / max}%` }} />
        </span>
      ))}
    </div>
  );
}

/* Only the two simulated bills cross the hydration boundary, not the traces or evaluator. */
export function costCutFor(live: number, oxford: number) {
  if (!(live > 0 && oxford >= 0 && Number.isFinite(live + oxford))) throw new Error('Invalid Oxford replay costs');
  const change = (oxford / live - 1).toLocaleString('en-US', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 1 });
  const bills = [bill('Live only', 1, live), bill('Oxford', 2, oxford)];
  const label = `Default calculator replay: ${change} in token cost with Oxford versus Live only.`;
  const footer = <p className="cost-cut__note">One simulated conversation. <a href={siteHref('/runtime/routing/#calculator')}>Try the Oxford calculator</a></p>;
  return function CostCut() {
    const { ref, phase } = useReveal<HTMLDivElement>();
    return (
      <Chart id="cost-cut" label={label} series={bills} framed={false} className="cost-cut-chart" footer={footer}>
        <div ref={ref} className="cost-cut" data-phase={phase} data-live-usd={live} data-oxford-usd={oxford}>
          <p className="cost-cut__claim">
            <span className="cost-cut__num">{change}</span>
            <span className="cost-cut__label">Token cost vs. Live</span>
          </p>
          <CostPlot bills={bills} />
        </div>
      </Chart>
    );
  };
}
