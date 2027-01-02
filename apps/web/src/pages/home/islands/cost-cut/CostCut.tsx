import { Chart, ChartBarMark } from '@merlin/ui';
import { siteHref } from '../../../../data/site';
import { useReveal } from '../reveal';

export type CostCutInput = {
  baselineLabel: string;
  policyLabel: string;
  baselineUsd: number;
  policyUsd: number;
  note: string;
};

const bill = (label: string, series: number, usd: number) => ({ label: `${label} · $${usd.toFixed(2)}`, series, mark: 'bar' as const });

const percent = (value: number) =>
  value.toLocaleString('en-US', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 1 });

/* Two bars on one scale: line 1 is the full default bill, line 2 keeps the
   tuned policy bill and cuts the discount off beside it with clear air. */
function CostPlot({ input }: { input: CostCutInput }) {
  const keptPct = 100 * input.policyUsd / input.baselineUsd;
  const cutPct = 100 * Math.max(0, input.baselineUsd - input.policyUsd) / input.baselineUsd;
  return (
    <div className="cost-cut__plot">
      <span className="cost-cut__track">
        <ChartBarMark series={1} share={1} className="cost-cut__fill cost-cut__fill--live" />
      </span>
      <span className="cost-cut__track">
        <ChartBarMark series={2} share={keptPct / 100} className="cost-cut__fill cost-cut__fill--auto" />
        <ChartBarMark series={3} share={cutPct / 100} className="cost-cut__cut" style={{ inlineSize: `calc(${cutPct}% - var(--space-2))` }} />
      </span>
    </div>
  );
}

function CostStage({ input, change }: { input: CostCutInput; change: string }) {
  const { ref, phase } = useReveal<HTMLDivElement>();
  return (
    <div ref={ref} className="cost-cut" data-phase={phase}
      data-baseline-usd={input.baselineUsd} data-policy-usd={input.policyUsd}
      data-baseline-label={input.baselineLabel} data-policy-label={input.policyLabel} data-note={input.note}>
      <p className="cost-cut__claim">
        <span className="cost-cut__num">{change}</span>
        <span className="cost-cut__label">Token cost vs. defaults</span>
      </p>
      <CostPlot input={input} />
    </div>
  );
}

function PolicyCut({ input, change }: { input: CostCutInput; change: string }) {
  const series = [
    bill(input.baselineLabel, 1, input.baselineUsd),
    bill(input.policyLabel, 2, input.policyUsd),
    bill('Savings', 3, Math.max(0, input.baselineUsd - input.policyUsd)),
  ];
  const label = `Session token cost at API rates: $${input.policyUsd.toFixed(2)} tuned policy plus $${(input.baselineUsd - input.policyUsd).toFixed(2)} savings versus $${input.baselineUsd.toFixed(2)} ${input.baselineLabel} (${change}).`;
  const footer = (
    <p className="cost-cut__note">
      {input.note}{' '}
      <a href={siteHref('/runtime/routing/#claude-code-fit')}>See the full policy and cost breakdown →</a>
    </p>
  );
  return (
    <Chart id="cost-cut" label={label} series={series} framed={false} className="cost-cut-chart" footer={footer}>
      <CostStage input={input} change={change} />
    </Chart>
  );
}

/* Only serializable strings and catalog bills cross the hydration boundary:
   the server island writes them to data-* and the client loader reads the same
   dataset values, so SSR and hydrated markup stay byte-identical. */
export function costCutFor(input: CostCutInput) {
  if (!(input.baselineUsd > 0 && input.policyUsd >= 0 && Number.isFinite(input.baselineUsd + input.policyUsd))) {
    throw new Error('Invalid policy comparison costs');
  }
  const strings = [input.baselineLabel, input.policyLabel, input.note];
  if (strings.some(text => text.trim().length === 0)) throw new Error('Invalid policy comparison strings');
  const change = percent(input.policyUsd / input.baselineUsd - 1);
  return function CostCut() {
    return <PolicyCut input={input} change={change} />;
  };
}
