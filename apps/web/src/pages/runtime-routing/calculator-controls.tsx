import { profileById, PROVIDER_PROFILES, type ProviderProfile, type Tier } from '../../data/batch-catalog.ts';
import { formatNumber } from '../../data/batch-workloads.ts';
import { POLICY_PRESETS, type PolicyScenarioInputs } from './policy-model.ts';
import { ChoiceRow, SelectField, SliderField } from './calculator-fields.tsx';

type Patch = (next: Partial<PolicyScenarioInputs>) => void;
type ControlsProps = {
  inputs: PolicyScenarioInputs;
  effectiveWaitSeconds: number;
  onPatch: Patch;
  onPreset: (id: string) => void;
};

const defaultTier = (profileId: string): Tier => {
  const profile = profileById(profileId);
  return profile.tiers.find((tier) => tier.id === 'live') ?? profile.tiers[0];
};
const firstWrite = (tier: Tier): string => tier.cache.writes[0]?.id ?? '';
const tokenDisplay = (value: number): string => `${formatNumber(value, 0)} tokens`;

function PresetPicker({ inputs, onPreset }: Pick<ControlsProps, 'inputs' | 'onPreset'>) {
  const options = POLICY_PRESETS.map((preset) => ({ id: preset.id, label: preset.label }));
  return <ChoiceRow label="Policy scenario presets" options={options}
    value={inputs.presetId} onSelect={onPreset} />;
}

const profilePatch = (profileId: string): Partial<PolicyScenarioInputs> => {
  const tier = defaultTier(profileId);
  return { profileId, tier: tier.id, cacheWriteId: firstWrite(tier) };
};
const tierPatch = (profile: ProviderProfile, tierId: string): Partial<PolicyScenarioInputs> => {
  const tier = profile.tiers.find((candidate) => candidate.id === tierId) ?? profile.tiers[0];
  return { tier: tier.id, cacheWriteId: firstWrite(tier) };
};

function ProfileSelect({ profile, onChange }: { profile: ProviderProfile; onChange: (id: string) => void }) {
  return (
    <SelectField id="batch-calc-profile" label="Model profile" value={profile.id} onChange={onChange}>
      {PROVIDER_PROFILES.map((option) => (
        <option key={option.id} value={option.id}>{option.provider} · {option.model}</option>
      ))}
    </SelectField>
  );
}

function TierSelect({ profile, tier, onChange }: {
  profile: ProviderProfile; tier: Tier; onChange: (id: string) => void;
}) {
  return (
    <SelectField id="batch-calc-tier" label="API tier" value={tier.id} onChange={onChange}>
      {profile.tiers.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
    </SelectField>
  );
}

function WriteSelect({ tier, value, onChange }: {
  tier: Tier; value: string; onChange: (id: string) => void;
}) {
  return (
    <SelectField id="batch-calc-write" label="Cache write lifetime" value={value} onChange={onChange}>
      {tier.cache.writes.length > 0
        ? tier.cache.writes.map((write) => <option key={write.id} value={write.id}>{write.label}</option>)
        : <option value="">Catalog default</option>}
    </SelectField>
  );
}

function TargetSelects({ inputs, onPatch }: Pick<ControlsProps, 'inputs' | 'onPatch'>) {
  const profile = profileById(inputs.profileId);
  const tier = profile.tiers.find((candidate) => candidate.id === inputs.tier) ?? profile.tiers[0];
  return (
    <fieldset className="batch-calc-group">
      <legend>Declared policy target</legend>
      <div className="batch-calc-pair">
        <ProfileSelect profile={profile} onChange={(id) => { onPatch(profilePatch(id)); }} />
        <TierSelect profile={profile} tier={tier} onChange={(id) => { onPatch(tierPatch(profile, id)); }} />
      </div>
      <WriteSelect tier={tier} value={inputs.cacheWriteId}
        onChange={(cacheWriteId) => { onPatch({ cacheWriteId }); }} />
    </fieldset>
  );
}

function TokenSliders({ inputs, onPatch }: Pick<ControlsProps, 'inputs' | 'onPatch'>) {
  return (
    <>
      <SliderField idKey="prefix" label="Prefix tokens" min={0} max={500_000} step={1_000}
        value={inputs.prefixTokens} display={tokenDisplay(inputs.prefixTokens)} ariaText={tokenDisplay(inputs.prefixTokens)}
        onChange={(prefixTokens) => { onPatch({ prefixTokens }); }} />
      <SliderField idKey="fresh" label="Fresh input tokens" min={0} max={50_000} step={500}
        value={inputs.freshInputTokens} display={tokenDisplay(inputs.freshInputTokens)} ariaText={tokenDisplay(inputs.freshInputTokens)}
        onChange={(freshInputTokens) => { onPatch({ freshInputTokens }); }} />
      <SliderField idKey="output" label="Output tokens" min={256} max={32_000} step={1}
        value={inputs.outputTokens} display={tokenDisplay(inputs.outputTokens)} ariaText={tokenDisplay(inputs.outputTokens)}
        onChange={(outputTokens) => { onPatch({ outputTokens }); }} />
    </>
  );
}

function QueueSlider({ inputs, effectiveWaitSeconds, onPatch }: Omit<ControlsProps, 'onPreset'>) {
  const minutes = inputs.queueWaitSeconds === null ? 0 : inputs.queueWaitSeconds / 60;
  const display = inputs.queueWaitSeconds === null ? 'Catalog default' : `${formatNumber(minutes, 0)} min`;
  return (
    <>
      <SliderField idKey="queue" label="Queue wait override (minutes)" min={0} max={2_880} step={1}
        value={minutes} display={display} ariaText={`${formatNumber(effectiveWaitSeconds, 0)} seconds effective wait`}
        onChange={(value) => { onPatch({ queueWaitSeconds: value === 0 ? null : value * 60 }); }} />
      <p className="batch-calc-note">
        Effective policy queue wait: {formatNumber(effectiveWaitSeconds, 0)} seconds. Catalog default uses the typical wait for deferred tiers; interactive tiers start immediately.
      </p>
    </>
  );
}

function TurnFields(props: Omit<ControlsProps, 'onPreset'>) {
  return (
    <fieldset className="batch-calc-group">
      <legend>Turn and queue assumptions</legend>
      <TokenSliders inputs={props.inputs} onPatch={props.onPatch} />
      <QueueSlider {...props} />
    </fieldset>
  );
}

const PRICING_DATES = [
  { id: '2026-12-23', label: '23 Dec 2026' },
  { id: '2027-01-12', label: '12 Jan 2027' },
] as const;

function AdvancedFields({ inputs, onPatch }: Pick<ControlsProps, 'inputs' | 'onPatch'>) {
  return (
    <details className="batch-calc-details">
      <summary className="batch-calc-summary">Advanced assumptions: pricing date and attempts</summary>
      <ChoiceRow label="Pricing date" options={PRICING_DATES} value={inputs.pricingDate}
        onSelect={(pricingDate) => { onPatch({ pricingDate }); }} />
      <SliderField idKey="attempts" label="Attempts per verified pass" min={1} max={100} step={1}
        value={inputs.attemptsPerPass} display={`${formatNumber(inputs.attemptsPerPass, 0)}×`}
        ariaText={`${formatNumber(inputs.attemptsPerPass, 0)} attempts per verified pass`}
        onChange={(attemptsPerPass) => { onPatch({ attemptsPerPass }); }} />
    </details>
  );
}

export function PolicyControls(props: ControlsProps) {
  return (
    <>
      <PresetPicker inputs={props.inputs} onPreset={props.onPreset} />
      <div className="batch-calc-groups">
        <TargetSelects inputs={props.inputs} onPatch={props.onPatch} />
        <TurnFields {...props} />
      </div>
      <AdvancedFields inputs={props.inputs} onPatch={props.onPatch} />
    </>
  );
}
