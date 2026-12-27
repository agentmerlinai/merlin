import { useMemo, useState } from 'react';
import type { Route } from '../../data/batch-catalog.ts';
import {
  ESTIMATION_DEFAULTS,
  WORKLOAD_AGGREGATES,
  estimateQueue,
  profileById,
  workloadSteps,
  type EstimationInputs,
  type WorkloadAggregates,
  type WorkloadSelection,
  type WorkloadSteps,
} from '../../data/batch-estimation.ts';
import { HostSpeedFields, RoutingFields } from './calculator-advanced.tsx';
import { CatalogDetails } from './calculator-catalog.tsx';
import { ProviderFields, PresetFields, WorkloadFields } from './calculator-controls.tsx';
import { CalculatorSummary, OutputBreakdown } from './calculator-output.tsx';
import type { AggregatePatch, Patch } from './calculator-types.ts';

/* The live queue calculator. State starts at the estimator defaults, so the
   server render and hydrated island paint the same first frame. */
const jobComposition = (selection: WorkloadSelection, workload: WorkloadSteps): string => {
  if (selection === 'mixed') return 'Reference mix of workflow runs.';
  const count = workload.steps.length;
  return `${count} ${count === 1 ? 'step' : 'steps'} per workflow run.`;
};

export function CostModelCalculator() {
  const [selection, setSelection] = useState<WorkloadSelection>('mixed');
  const [aggregates, setAggregates] = useState<WorkloadAggregates>({ ...WORKLOAD_AGGREGATES.mixed });
  const [inputs, setInputs] = useState<EstimationInputs>({ ...ESTIMATION_DEFAULTS });
  const profile = profileById(inputs.profileId);
  const workload = useMemo(() => workloadSteps(selection, aggregates), [selection, aggregates]);
  const out = useMemo(() => estimateQueue(inputs, workload), [inputs, workload]);

  const patch: Patch = (next) => { setInputs((prev) => ({ ...prev, ...next })); };
  const patchAggregates: AggregatePatch = (next) => { setAggregates((prev) => ({ ...prev, ...next })); };
  const select = (next: WorkloadSelection) => {
    setSelection(next);
    setAggregates({ ...WORKLOAD_AGGREGATES[next] });
  };
  const changeProfile = (profileId: string) => {
    const next = profileById(profileId);
    const offered = new Set(next.tiers.map((tier) => tier.id));
    setInputs((prev) => {
      const cacheWriteIds: Partial<Record<Route, string>> = {};
      for (const tier of next.tiers) {
        const chosen = prev.cacheWriteIds[tier.id];
        if (chosen !== undefined && tier.cache.writes.some((write) => write.id === chosen)) {
          cacheWriteIds[tier.id] = chosen;
        }
      }
      const mode = prev.mode === 'auto' || offered.has(prev.mode) ? prev.mode : 'auto';
      return { ...prev, profileId, mode, cacheWriteIds };
    });
  };
  const reset = () => {
    setSelection('mixed');
    setAggregates({ ...WORKLOAD_AGGREGATES.mixed });
    setInputs({ ...ESTIMATION_DEFAULTS });
  };

  return (
    <div className="batch-calc">
      <div className="batch-calc-groups">
        <PresetFields selection={selection} onSelect={select} />
        <ProviderFields profile={profile} inputs={inputs} patch={patch} onChangeProfile={changeProfile} />
      </div>
      <CalculatorSummary out={out} inputs={inputs} profile={profile} onReset={reset} />
      {/* One descriptive expert door: every non-primary knob sinks here, grouped by question. */}
      <details id="batch-calc-section-tune" className="batch-calc-details">
        <summary className="batch-calc-summary">
          Tune assumptions: cache, host, speeds, waits &amp; fees
        </summary>
        <div className="batch-calc-groups">
          <WorkloadFields selection={selection} aggregates={aggregates} inputs={inputs}
            patch={patch} aggregatePatch={patchAggregates} />
          <HostSpeedFields inputs={inputs} patch={patch} />
          <RoutingFields profile={profile} inputs={inputs} patch={patch} />
        </div>
      </details>
      <OutputBreakdown out={out} inputs={inputs} profile={profile}
        composition={jobComposition(selection, workload)} />
      <CatalogDetails profile={profile} />
    </div>
  );
}
