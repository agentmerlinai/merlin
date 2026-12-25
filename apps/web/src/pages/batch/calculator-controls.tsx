import { Button } from '@merlin/ui';
import { WORKLOAD_AGGREGATES, type WorkloadSelection } from '../../data/batch-estimation.ts';
import { formatNumber, formatPercent } from '../../data/batch-workloads.ts';
import {
  CATALOG_ROUTES,
  MODELS_BY_PROVIDER,
  PROVIDERS,
  int,
  pct,
} from './calculator-format.ts';
import { ChoiceRow, SelectField, SliderField } from './calculator-fields.tsx';
import type { CalculatorState, Patch, WorkloadFieldsProps } from './calculator-types.ts';
import type { ProviderProfile, Route } from '../../data/batch-catalog.ts';

const PRESETS: readonly { id: WorkloadSelection; label: string }[] = [
  { id: 'mixed', label: 'Published mix' },
  { id: 'triage', label: 'Triage' },
  { id: 'documentation', label: 'Documentation' },
  { id: 'code-review', label: 'Code review' },
  { id: 'tests', label: 'Tests' },
  { id: 'migration', label: 'Migration' },
  { id: 'custom', label: 'Custom' },
];

/* Fan-out: children per parent. Aggregates stay per agent; the estimator
   scales per-run totals for independent agents, one VM each. Tool time
   per turn stays the per-member driver. */
const FANOUT_OPTIONS = [
  { id: '0', label: '1 : 0 · solo' },
  { id: '1', label: '1 : 1' },
  { id: '3', label: '1 : 3' },
  { id: '10', label: '1 : 10' },
];

const CACHE_MODES = [
  { id: 'measured', label: 'Measured' },
  { id: 'forecast', label: 'Forecast' },
] as const;

const tokenRange = (base: number) => ({
  min: base === 0 ? 1_000 : base * 0.1,
  max: base * 4,
  step: Math.max(1, base / 200),
});

function PresetRow({ selection, onSelect }: {
  selection: WorkloadSelection;
  onSelect: (selection: WorkloadSelection) => void;
}) {
  return (
    <div className="batch-calc-presets">
      {PRESETS.map((preset) => (
        <Button key={preset.id} type="button" size="sm" variant="outline"
          aria-pressed={selection === preset.id} onClick={() => { onSelect(preset.id); }}>
          {preset.label}
        </Button>
      ))}
    </div>
  );
}

function TokenSliders({ selection, aggregates, aggregatePatch }: WorkloadFieldsProps) {
  const base = WORKLOAD_AGGREGATES[selection];
  const range = tokenRange(base.inputTokensPerJob);
  return (
    <>
      <SliderField idKey="inputTokensPerJob" label="Input tokens per turn" {...range}
        value={aggregates.inputTokensPerJob} display={int(aggregates.inputTokensPerJob)}
        ariaText={`${int(aggregates.inputTokensPerJob)} tokens`}
        onChange={(inputTokensPerJob) => { aggregatePatch({ inputTokensPerJob }); }} />
      <SliderField idKey="inputPerOutput" label="Input : output ratio" min={1} max={100} step={0.1}
        value={aggregates.inputPerOutput} display={`${formatNumber(aggregates.inputPerOutput, 1)} : 1`}
        ariaText={`${formatNumber(aggregates.inputPerOutput, 1)} to 1`}
        onChange={(inputPerOutput) => { aggregatePatch({ inputPerOutput }); }} />
      <SliderField idKey="turnsPerJob" label="Turns per agent per run" min={1} max={60} step={1}
        value={aggregates.turnsPerJob} display={String(Math.round(aggregates.turnsPerJob))}
        ariaText={`${Math.round(aggregates.turnsPerJob)} turns`}
        onChange={(turnsPerJob) => { aggregatePatch({ turnsPerJob }); }} />
      <SliderField idKey="toolSecondsPerJob" label="Tool time per turn" min={0} max={Math.max(300, base.toolSecondsPerJob * 4)} step={1}
        value={aggregates.toolSecondsPerJob} display={`${Math.round(aggregates.toolSecondsPerJob)} s`}
        ariaText={`${Math.round(aggregates.toolSecondsPerJob)} seconds`}
        onChange={(toolSecondsPerJob) => { aggregatePatch({ toolSecondsPerJob }); }} />
    </>
  );
}

function MeasuredShareSliders({ aggregates, aggregatePatch }: WorkloadFieldsProps) {
  return (
    <>
      <SliderField idKey="liveCache" label="Live cache read share (measured)" min={0} max={0.98} step={0.01}
        value={aggregates.liveCache} display={formatPercent(aggregates.liveCache, 0)}
        ariaText={formatPercent(aggregates.liveCache, 0)}
        onChange={(liveCache) => { aggregatePatch({ liveCache }); }} />
      <SliderField idKey="batchCache" label="Waiting cache read share (measured)" min={0} max={0.98} step={0.01}
        value={aggregates.batchCache} display={formatPercent(aggregates.batchCache, 0)}
        ariaText={formatPercent(aggregates.batchCache, 0)}
        onChange={(batchCache) => { aggregatePatch({ batchCache }); }} />
    </>
  );
}

function ForecastPrefixSlider({ inputs, patch }: WorkloadFieldsProps) {
  return (
    <SliderField idKey="prefixShare" label="Reusable prefix share (forecast)" min={0} max={1} step={0.01}
      value={inputs.prefixShare} display={pct(inputs.prefixShare, 0)}
      ariaText={pct(inputs.prefixShare, 0)}
      onChange={(prefixShare) => { patch({ prefixShare }); }} />
  );
}

function WriteShareFields({ inputs, patch }: { inputs: CalculatorState['inputs']; patch: Patch }) {
  const seed = inputs.writeShare === null;
  return (
    <div>
      <ChoiceRow label="Cache write share" value={seed ? 'seed' : 'explicit'}
        options={[{ id: 'seed', label: 'Use measured seed' }, { id: 'explicit', label: 'Explicit share' }]}
        onSelect={(id) => { patch({ writeShare: id === 'seed' ? null : (inputs.writeShare ?? 0.05) }); }} />
      <p className="batch-calc-fixed">
        {seed ? 'Use the workload’s per-step write assumptions.' : 'Share of total input written to cache, capped at uncached tokens.'}
      </p>
      {seed ? null : (
        <SliderField idKey="writeShare" label="Explicit write share" min={0} max={1} step={0.01}
          value={inputs.writeShare ?? 0} display={pct(inputs.writeShare, 0)}
          ariaText={pct(inputs.writeShare, 0)}
          onChange={(writeShare) => { patch({ writeShare }); }} />
      )}
    </div>
  );
}

function CacheFields(props: WorkloadFieldsProps) {
  const { aggregates, inputs, patch, aggregatePatch } = props;
  return (
    <>
      <ChoiceRow label="Cache model" options={CACHE_MODES} value={inputs.cacheMode}
        onSelect={(id) => { patch({ cacheMode: id === 'forecast' ? 'forecast' : 'measured' }); }} />
      {inputs.cacheMode === 'measured'
        ? <MeasuredShareSliders selection={props.selection} aggregates={aggregates} inputs={inputs} patch={patch} aggregatePatch={aggregatePatch} />
        : <ForecastPrefixSlider {...props} />}
      <WriteShareFields inputs={inputs} patch={patch} />
    </>
  );
}

export function PresetFields({ selection, onSelect }: {
  selection: WorkloadSelection;
  onSelect: (selection: WorkloadSelection) => void;
}) {
  return (
    <fieldset className="batch-calc-group">
      <legend>1 · Your work</legend>
      <PresetRow selection={selection} onSelect={onSelect} />
    </fieldset>
  );
}

function FanoutField({ inputs, patch }: Pick<CalculatorState, 'inputs' | 'patch'>) {
  return (
    <ChoiceRow label="Fan-out (parent : children)" options={FANOUT_OPTIONS}
      value={String(inputs.fanoutChildren)}
      onSelect={(id) => { patch({ fanoutChildren: Number(id) }); }} />
  );
}

function LoadSlider({ inputs, patch }: Pick<WorkloadFieldsProps, 'inputs' | 'patch'>) {
  return (
    <SliderField idKey="jobsPerHour" label="Workflow runs per hour" min={10} max={5_000} step={10}
      value={inputs.jobsPerHour} display={int(inputs.jobsPerHour)}
      ariaText={`${int(inputs.jobsPerHour)} runs per hour`}
      onChange={(jobsPerHour) => { patch({ jobsPerHour }); }} />
  );
}

/* Expert-door content, not a section: token and cache detail behind the tune door. */
export function WorkloadFields(props: WorkloadFieldsProps) {
  return (
    <fieldset className="batch-calc-group">
      <legend>Workload &amp; cache</legend>
      <FanoutField inputs={props.inputs} patch={props.patch} />
      <TokenSliders {...props} />
      <CacheFields {...props} />
    </fieldset>
  );
}

function ModelSelect({ profile, inputs, onChangeProfile }: {
  profile: ProviderProfile;
  inputs: CalculatorState['inputs'];
  onChangeProfile: (id: string) => void;
}) {
  const models = MODELS_BY_PROVIDER.get(profile.provider) ?? [];
  return (
    <SelectField id="batch-calc-model" label="Model" value={inputs.profileId} onChange={onChangeProfile}>
      {models.map((model) => <option key={model.id} value={model.id}>{model.model}</option>)}
    </SelectField>
  );
}

function RouteModeFields({ profile, inputs, patch }: {
  profile: ProviderProfile;
  inputs: CalculatorState['inputs'];
  patch: Patch;
}) {
  const options = [
    { id: 'auto', label: 'Auto' },
    ...profile.tiers.map((tier) => ({ id: tier.id, label: tier.label })),
  ];
  return (
    <ChoiceRow label="Route mode" options={options} value={inputs.mode}
      onSelect={(id) => { patch({ mode: id === 'auto' ? 'auto' : id as Route }); }} />
  );
}

function ProviderSelect({ profile, onChangeProfile }: {
  profile: ProviderProfile;
  onChangeProfile: (id: string) => void;
}) {
  return (
    <SelectField id="batch-calc-provider" label="Provider" value={profile.provider}
      onChange={(provider) => {
        const first = MODELS_BY_PROVIDER.get(provider)?.[0];
        if (first) onChangeProfile(first.id);
      }}>
      {PROVIDERS.map((provider) => <option key={provider} value={provider}>{provider}</option>)}
    </SelectField>
  );
}

function UnsupportedNote({ profile }: { profile: ProviderProfile }) {
  const unsupported = CATALOG_ROUTES.filter((route) => !profile.tiers.some((tier) => tier.id === route.id));
  if (unsupported.length === 0) return null;
  return (
    <p className="batch-calc-fixed">
      Not offered here (hidden, not substituted): {unsupported.map((route) => route.label).join(', ')}.
    </p>
  );
}

export function ProviderFields({ profile, inputs, patch, onChangeProfile }: {
  profile: ProviderProfile;
  inputs: CalculatorState['inputs'];
  patch: Patch;
  onChangeProfile: (id: string) => void;
}) {
  return (
    <fieldset className="batch-calc-group">
      <legend>2 · Where it runs</legend>
      <div className="batch-calc-pair">
        <ProviderSelect profile={profile} onChangeProfile={onChangeProfile} />
        <ModelSelect profile={profile} inputs={inputs} onChangeProfile={onChangeProfile} />
      </div>
      <RouteModeFields profile={profile} inputs={inputs} patch={patch} />
      <LoadSlider inputs={inputs} patch={patch} />
      <UnsupportedNote profile={profile} />
    </fieldset>
  );
}
