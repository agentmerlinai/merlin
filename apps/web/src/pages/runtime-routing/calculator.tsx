import { useMemo, useState } from 'react';
import { CatalogDetails } from './calculator-catalog.tsx';
import { PolicyControls } from './calculator-controls.tsx';
import { CalculatorSummary, ComparisonTable } from './calculator-output.tsx';
import { POLICY_PRESETS, runPolicyScenario, type PolicyScenarioInputs } from './policy-model.ts';

const INPUT_KEYS = [
  'profileId', 'tier', 'cacheWriteId', 'baselineProfileId', 'baselineTier', 'baselineCacheWriteId',
  'prefixTokens', 'freshInputTokens', 'outputTokens', 'queueWaitSeconds', 'pricingDate', 'attemptsPerPass',
] as const;
const sameInputs = (a: PolicyScenarioInputs, b: PolicyScenarioInputs): boolean =>
  INPUT_KEYS.every((key) => a[key] === b[key]);
const matchPreset = (inputs: PolicyScenarioInputs): PolicyScenarioInputs => ({
  ...inputs,
  presetId: POLICY_PRESETS.find((preset) => sameInputs(preset.inputs, inputs))?.id ?? 'custom',
});

const presetById = (id: string) => {
  const preset = POLICY_PRESETS.find((candidate) => candidate.id === id);
  if (!preset) throw new Error(`Unknown policy preset: ${id}`);
  return preset;
};

function usePolicyInputs() {
  const [inputs, setInputs] = useState<PolicyScenarioInputs>(() => ({ ...POLICY_PRESETS[0].inputs }));
  const patch = (next: Partial<PolicyScenarioInputs>) => {
    setInputs((previous) => matchPreset({ ...previous, ...next }));
  };
  const selectPreset = (id: string) => { setInputs({ ...presetById(id).inputs }); };
  const reset = () => { setInputs({ ...POLICY_PRESETS[0].inputs }); };
  return { inputs, patch, selectPreset, reset };
}

/* State starts at a deterministic preset so server and hydrated client paint
   the same first frame. Every edit re-matches presets by scenario values. */
export function RoutingPolicyCalculator() {
  const { inputs, patch, selectPreset, reset } = usePolicyInputs();
  const result = useMemo(() => runPolicyScenario(inputs), [inputs]);
  return (
    <div className="batch-calc">
      <CalculatorSummary result={result} onReset={reset} />
      <PolicyControls inputs={inputs} effectiveWaitSeconds={result.policyBill.providerWaitSeconds}
        onPatch={patch} onPreset={selectPreset} />
      <ComparisonTable inputs={inputs} />
      <CatalogDetails bill={result.policyBill} />
    </div>
  );
}
