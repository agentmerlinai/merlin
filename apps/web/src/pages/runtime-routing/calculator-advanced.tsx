import { Time, formatTimeModel, formatTimeText, type TimeUnit } from '@merlin/ui';
import type { Tier } from '../../data/batch-catalog.ts';
import { formatNumber } from '../../data/batch-workloads.ts';
import { DEFAULT_WIRE_EVAL_SETTINGS } from '../../data/wire-eval.ts';
import { pct } from './calculator-format.ts';
import { ChoiceRow, SliderField } from './calculator-fields.tsx';
import type { Slice } from './calculator-types.ts';
import { ttlText } from './wire-gap-calculator-model.ts';

/* Pinned unit + digits match the slider step so dragging never switches unit. */
const sliderTime = (seconds: number, unit: TimeUnit, digits: number): { display: string; ariaText: string } => {
  const input = { kind: 'duration' as const, seconds, unit, digits };
  return { display: formatTimeText(input), ariaText: formatTimeModel(input).aria };
};

const IMPLICIT_TTL_CHOICES = [
  { id: 'off', label: 'Off' },
  { id: '3600', label: ttlText(3600) },
  { id: '21600', label: ttlText(21600) },
  { id: '86400', label: ttlText(86400) },
  { id: '604800', label: ttlText(604800) },
];

function SessionWaitBudget({ inputs, patch }: { inputs: Slice['inputs']; patch: Slice['patch'] }) {
  const enabled = inputs.sessionWaitBudgetSec > 0;
  const minutes = enabled ? inputs.sessionWaitBudgetSec / 60 : 30;
  return (
    <div>
      <ChoiceRow label="Frozen-wait budget per session" value={enabled ? 'on' : 'off'}
        options={[{ id: 'off', label: 'Off' }, { id: 'on', label: 'Cap frozen wait' }]}
        onSelect={(id) => { patch({ sessionWaitBudgetSec: id === 'on' ? 1_800 : 0 }); }} />
      {enabled ? (
        <SliderField idKey="sessionWaitBudget" label="Frozen wait cap per session" min={5} max={180} step={5}
          value={minutes} {...sliderTime(minutes * 60, 'min', 0)}
          onChange={(value) => { patch({ sessionWaitBudgetSec: value * 60 }); }} />
      ) : null}
    </div>
  );
}

function WaitSlider({ tier, inputs, patchSettings }: { tier: Tier } & Pick<Slice, 'inputs' | 'patchSettings'>) {
  const seconds = inputs.settings.tierWaitSeconds[tier.id] ?? tier.typicalWaitSeconds;
  const max = Math.max(180, Math.ceil((tier.typicalWaitSeconds * 2) / 60 / 30) * 30);
  const minutes = seconds / 60;
  return (
    <SliderField idKey={`wait-${tier.id}`} label={`${tier.label} wait (catalog ${formatTimeText({ kind: 'duration', seconds: tier.typicalWaitSeconds })})`}
      min={1} max={max} step={1} value={minutes} {...sliderTime(seconds, 'min', 0)}
      onChange={(value) => { patchSettings({ tierWaitSeconds: { ...inputs.settings.tierWaitSeconds, [tier.id]: value * 60 } }); }} />
  );
}

function TierWaitSliders({ profile, inputs, patchSettings }: Pick<Slice, 'profile' | 'inputs' | 'patchSettings'>) {
  const tiers = profile.tiers.filter((tier) => tier.typicalWaitSeconds > 0 || tier.freezeWhileWaiting);
  if (tiers.length === 0) return null;
  return (
    <>
      <span className="batch-calc-fixed">Per-route wait (catalog default shown)</span>
      {tiers.map((tier) => (
        <WaitSlider key={tier.id} tier={tier} inputs={inputs} patchSettings={patchSettings} />
      ))}
    </>
  );
}

export function WaitFields({ profile, inputs, patch, patchSettings }: Slice) {
  return (
    <fieldset className="batch-calc-group">
      <legend>2 · Queue waits &amp; budget</legend>
      <SessionWaitBudget inputs={inputs} patch={patch} />
      <TierWaitSliders profile={profile} inputs={inputs} patchSettings={patchSettings} />
    </fieldset>
  );
}

function PricingDateField({ profile, inputs, patchSettings }: Pick<Slice, 'profile' | 'inputs' | 'patchSettings'>) {
  const dates = profile.tiers.flatMap(({ cache }) => cache.futureWrite ? [cache.futureWrite.effectiveDate] : []);
  const unique = [...new Set([DEFAULT_WIRE_EVAL_SETTINGS.pricingDate, ...dates])];
  const options = unique.map((id) => ({ id, label: <Time kind="instant" iso={id} /> }));
  return (
    <ChoiceRow label="Pricing date" value={inputs.settings.pricingDate}
      options={options} onSelect={(pricingDate) => { patchSettings({ pricingDate }); }} />
  );
}

function ImplicitTtlField({ inputs, patchSettings }: Pick<Slice, 'inputs' | 'patchSettings'>) {
  const value = inputs.settings.implicitTtlSeconds === undefined ? 'off' : String(inputs.settings.implicitTtlSeconds);
  return (
    <ChoiceRow label="Implicit cache TTL (when provider keeps cache alive itself)" value={value}
      options={IMPLICIT_TTL_CHOICES}
      onSelect={(id) => { patchSettings({ implicitTtlSeconds: id === 'off' ? undefined : Number(id) }); }} />
  );
}

function ScaleSliders({ inputs, patchSettings }: Pick<Slice, 'inputs' | 'patchSettings'>) {
  return (
    <>
      <SliderField idKey="deadlinePenaltyUsd" label="Deadline penalty (USD per missed deadline)" min={0} max={0.2} step={0.005}
        value={inputs.settings.deadlinePenaltyUsd} display={`$${inputs.settings.deadlinePenaltyUsd.toFixed(3)}`}
        ariaText={`${inputs.settings.deadlinePenaltyUsd.toFixed(3)} dollars per missed deadline`}
        onChange={(deadlinePenaltyUsd) => { patchSettings({ deadlinePenaltyUsd }); }} />
      <SliderField idKey="batchCacheScale" label="Batch cache degradation (sensitivity)" min={0.3} max={1} step={0.05}
        value={inputs.settings.batchCacheScale} display={pct(inputs.settings.batchCacheScale, 0)}
        ariaText={`${pct(inputs.settings.batchCacheScale, 0)} of measured batch cache hits`}
        onChange={(batchCacheScale) => { patchSettings({ batchCacheScale }); }} />
      <SliderField idKey="tokenScale" label="Input token scale" min={0.25} max={2} step={0.05}
        value={inputs.settings.tokenScale} display={`${formatNumber(inputs.settings.tokenScale, 2)}×`}
        ariaText={`${formatNumber(inputs.settings.tokenScale, 2)} times input tokens`}
        onChange={(tokenScale) => { patchSettings({ tokenScale }); }} />
      <SliderField idKey="outputScale" label="Output token scale" min={0.25} max={4} step={0.05}
        value={inputs.settings.outputScale} display={`${formatNumber(inputs.settings.outputScale, 2)}×`}
        ariaText={`${formatNumber(inputs.settings.outputScale, 2)} times output tokens`}
        onChange={(outputScale) => { patchSettings({ outputScale }); }} />
    </>
  );
}

function ScopeChoices({ inputs, patchSettings }: Pick<Slice, 'inputs' | 'patchSettings'>) {
  return (
    <>
      <ChoiceRow label="Static prefix scope" value={inputs.settings.staticScope}
        options={[{ id: 'session', label: 'Per session' }, { id: 'harness', label: 'Per harness' }]}
        onSelect={(id) => { patchSettings({ staticScope: id === 'harness' ? 'harness' : 'session' }); }} />
      <ChoiceRow label="OpenAI instructions placement" value={inputs.settings.openaiInstructions}
        options={[{ id: 'developer', label: 'Developer message' }, { id: 'top-level', label: 'Top-level' }]}
        onSelect={(id) => { patchSettings({ openaiInstructions: id === 'top-level' ? 'top-level' : 'developer' }); }} />
      <ImplicitTtlField inputs={inputs} patchSettings={patchSettings} />
    </>
  );
}

export function AdvancedFields({ profile, inputs, patchSettings }: Slice) {
  return (
    <>
      <fieldset className="batch-calc-group">
        <legend>Pricing &amp; scales</legend>
        <PricingDateField profile={profile} inputs={inputs} patchSettings={patchSettings} />
        <ScaleSliders inputs={inputs} patchSettings={patchSettings} />
      </fieldset>
      <fieldset className="batch-calc-group">
        <legend>Cache shape</legend>
        <ScopeChoices inputs={inputs} patchSettings={patchSettings} />
      </fieldset>
    </>
  );
}
