import { Button, Table, type TableRow } from '@merlin/ui';
import { profileById, type ProviderProfile } from '../../data/batch-catalog.ts';
import { formatNumber, formatPercent } from '../../data/batch-workloads.ts';
import type { PolicyTarget } from '../../data/routing-policy.ts';
import {
  comparePolicyTargets,
  type PolicyScenarioInputs,
  type PolicyScenarioResult,
  type ScenarioBill,
} from './policy-model.ts';
import { Stat } from './calculator-fields.tsx';

const usd = (value: number): string => `$${formatNumber(value, Math.abs(value) < 1 ? 4 : 2)}`;
const waitText = (seconds: number): string => {
  if (seconds === 0) return '0s';
  return seconds % 60 === 0 ? `${formatNumber(seconds / 60, 0)}m` : `${formatNumber(seconds, 0)}s`;
};
const cacheStatus = (bill: ScenarioBill): string => bill.cacheHit ? 'Warm (hit)' : 'Cold (write)';

function SummaryStats({ result }: { result: PolicyScenarioResult }) {
  const { policyBill, baselineBill } = result;
  return (
    <dl className="batch-calc-stats">
      <Stat label="Policy bill" value={usd(policyBill.tokenBillUsd)} />
      <Stat label="Baseline bill" value={usd(baselineBill.tokenBillUsd)} />
      <Stat label="Saving vs baseline" value={formatPercent(result.savingVsBaselinePct / 100, 1)} />
      <Stat label="Provider wait" value={waitText(policyBill.providerWaitSeconds)} />
      <Stat label="Cache status" value={cacheStatus(policyBill)} />
    </dl>
  );
}

export function CalculatorSummary({ result, onReset }: {
  result: PolicyScenarioResult;
  onReset: () => void;
}) {
  return (
    <section className="batch-calc-outputs" aria-live="polite" aria-label="Policy scenario summary">
      <Button type="button" variant="outline" size="sm" onClick={onReset}>Reset policy scenario</Button>
      <SummaryStats result={result} />
      <p className="batch-calc-note">
        Bills are per attempt and use token spend for the saving. A verified pass uses {formatNumber(result.inputs.attemptsPerPass, 0)} {result.inputs.attemptsPerPass === 1 ? 'attempt' : 'attempts'}; the comparison total also includes fees, storage and local snapshot costs.
      </p>
    </section>
  );
}

const targetKey = (target: PolicyTarget): string =>
  `${target.profile}\0${target.tier}\0${target.cache_write ?? ''}`;
const baselineTarget = (inputs: PolicyScenarioInputs): PolicyTarget => ({
  profile: inputs.baselineProfileId,
  tier: inputs.baselineTier,
  cache_write: inputs.baselineCacheWriteId,
});
const targetOptions = (profile: ProviderProfile): PolicyTarget[] => profile.tiers.flatMap((tier) =>
  tier.cache.writes.map((write) => ({ profile: profile.id, tier: tier.id, cache_write: write.id })));
const alternativeTarget = (inputs: PolicyScenarioInputs): PolicyTarget | undefined => {
  const policy: PolicyTarget = {
    profile: inputs.profileId, tier: inputs.tier, cache_write: inputs.cacheWriteId,
  };
  const baseline = baselineTarget(inputs);
  return targetOptions(profileById(inputs.profileId)).find((target) =>
    targetKey(target) !== targetKey(policy) && targetKey(target) !== targetKey(baseline));
};

const COLUMNS = ['Target', 'Tier and write', 'Token bill', 'Total incl. fees/snapshot', 'Provider wait', 'Cache status'];
const comparisonRow = (bill: ScenarioBill): TableRow => [
  `${bill.profile.provider} · ${bill.profile.model}`,
  `${bill.tier.label} · ${bill.write?.label ?? 'Catalog default'}`,
  usd(bill.tokenBillUsd),
  usd(bill.totalFaceUsd),
  waitText(bill.providerWaitSeconds),
  cacheStatus(bill),
];

export function ComparisonTable({ inputs }: { inputs: PolicyScenarioInputs }) {
  const alternative = alternativeTarget(inputs);
  const extraTargets = [baselineTarget(inputs), ...(alternative ? [alternative] : [])];
  const rows = comparePolicyTargets(inputs, extraTargets).map(comparisonRow);
  return <Table size="sm" surface="none" label="Declared target cost comparison" columns={COLUMNS} rows={rows} />;
}
