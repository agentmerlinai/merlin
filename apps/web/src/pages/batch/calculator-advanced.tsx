import { Button, Cluster } from '@merlin/ui';
import { CATALOG_DATE, OPENROUTER_FEES, type ProviderProfile, type Tier } from '../../data/batch-catalog.ts';
import { feeRateFor } from '../../data/batch-estimation.ts';
import { formatNumber } from '../../data/batch-workloads.ts';
import { duration, int, pct, usd } from './calculator-format.ts';
import { ChoiceRow, SelectField, SliderField } from './calculator-fields.tsx';
import type { CalculatorState, Patch } from './calculator-types.ts';

type Slice = { inputs: CalculatorState['inputs']; patch: Patch };
type ProfileSlice = Slice & { profile: ProviderProfile };

const PAYMENT_OPTIONS = [
  { id: 'card', label: 'Card' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'business', label: 'Business' },
  { id: 'byok', label: 'BYOK' },
] as const;

function SlotSliders({ inputs, patch }: Slice) {
  return (
    <>
      <SliderField idKey="activeSlots" label="Concurrent slots" min={5} max={200} step={5}
        value={inputs.activeSlots} display={int(inputs.activeSlots)} ariaText={`${int(inputs.activeSlots)} slots`}
        onChange={(activeSlots) => { patch({ activeSlots }); }} />
      <SliderField idKey="machineRamGiB" label="Machine RAM" min={4} max={256} step={1}
        value={inputs.machineRamGiB} display={`${formatNumber(inputs.machineRamGiB, 1)} GiB`}
        ariaText={`${formatNumber(inputs.machineRamGiB, 1)} GiB`}
        onChange={(machineRamGiB) => { patch({ machineRamGiB }); }} />
      <SliderField idKey="machineDiskGiB" label="Machine disk" min={10} max={2_000} step={10}
        value={inputs.machineDiskGiB} display={`${int(inputs.machineDiskGiB)} GiB`}
        ariaText={`${int(inputs.machineDiskGiB)} GiB`}
        onChange={(machineDiskGiB) => { patch({ machineDiskGiB }); }} />
    </>
  );
}

function VariationSliders({ inputs, patch }: Slice) {
  return (
    <>
      <SliderField idKey="arrivalVariation" label="Arrival variation (CV)" min={0.1} max={3} step={0.05}
        value={inputs.arrivalVariation} display={formatNumber(inputs.arrivalVariation, 2)}
        ariaText={formatNumber(inputs.arrivalVariation, 2)}
        onChange={(arrivalVariation) => { patch({ arrivalVariation }); }} />
      <SliderField idKey="serviceVariation" label="Service variation (CV)" min={0.1} max={4} step={0.1}
        value={inputs.serviceVariation} display={formatNumber(inputs.serviceVariation, 2)}
        ariaText={formatNumber(inputs.serviceVariation, 2)}
        onChange={(serviceVariation) => { patch({ serviceVariation }); }} />
    </>
  );
}

function AgentSliders({ inputs, patch }: Slice) {
  return (
    <>
      <SliderField idKey="vmMiB" label="RAM per agent" min={128} max={2_048} step={64}
        value={inputs.vmMiB} display={`${int(inputs.vmMiB)} MiB`} ariaText={`${int(inputs.vmMiB)} MiB`}
        onChange={(vmMiB) => { patch({ vmMiB }); }} />
      <SliderField idKey="snapshotMiB" label="Snapshot size" min={16} max={512} step={16}
        value={inputs.snapshotMiB} display={`${int(inputs.snapshotMiB)} MiB`} ariaText={`${int(inputs.snapshotMiB)} MiB`}
        onChange={(snapshotMiB) => { patch({ snapshotMiB }); }} />
      <SliderField idKey="suspendedKiB" label="Suspended RAM per frozen agent" min={16} max={256} step={16}
        value={inputs.suspendedKiB} display={`${int(inputs.suspendedKiB)} KiB`} ariaText={`${int(inputs.suspendedKiB)} KiB`}
        onChange={(suspendedKiB) => { patch({ suspendedKiB }); }} />
    </>
  );
}

const CLUSTER_MODES = [
  { id: 'none', label: 'None' },
  { id: 'idle', label: 'Idle-freeze' },
  { id: 'resident', label: 'Resident' },
] as const;

/* One shared cluster service VM per run; cost stays per run at any fan-out. */
function ClusterSliders({ inputs, patch }: Slice) {
  return (
    <>
      <ChoiceRow label="Shared cluster VM" options={CLUSTER_MODES} value={inputs.clusterMode}
        onSelect={(id) => { patch({ clusterMode: id === 'idle' ? 'idle' : id === 'resident' ? 'resident' : 'none' }); }} />
      <SliderField idKey="clusterVmMiB" label="Cluster VM RAM" min={128} max={4_096} step={128}
        value={inputs.clusterVmMiB} display={`${int(inputs.clusterVmMiB)} MiB`} ariaText={`${int(inputs.clusterVmMiB)} MiB`}
        onChange={(clusterVmMiB) => { patch({ clusterVmMiB }); }} />
      <SliderField idKey="clusterSnapshotMiB" label="Cluster snapshot size" min={16} max={2_048} step={16}
        value={inputs.clusterSnapshotMiB} display={`${int(inputs.clusterSnapshotMiB)} MiB`} ariaText={`${int(inputs.clusterSnapshotMiB)} MiB`}
        onChange={(clusterSnapshotMiB) => { patch({ clusterSnapshotMiB }); }} />
      {inputs.clusterMode === 'idle' ? (
        <SliderField idKey="clusterLiveShare" label="Cluster live share of run time" min={0} max={1} step={0.01}
          value={inputs.clusterLiveShare} display={pct(inputs.clusterLiveShare, 0)} ariaText={pct(inputs.clusterLiveShare, 0)}
          onChange={(clusterLiveShare) => { patch({ clusterLiveShare }); }} />
      ) : null}
    </>
  );
}

/* Affinity shards partition the fleet queue; a cache miss pays delta transfer. */
function FleetSliders({ inputs, patch }: Slice) {
  return (
    <>
      <SliderField idKey="shards" label="Queue shards (affinity partitions)" min={1} max={16} step={1}
        value={inputs.shards} display={int(inputs.shards)} ariaText={`${int(inputs.shards)} shards`}
        onChange={(shards) => { patch({ shards }); }} />
      <SliderField idKey="rootCacheHitShare" label="Root/delta cache hit share" min={0} max={1} step={0.05}
        value={inputs.rootCacheHitShare} display={pct(inputs.rootCacheHitShare, 0)}
        ariaText={pct(inputs.rootCacheHitShare, 0)}
        onChange={(rootCacheHitShare) => { patch({ rootCacheHitShare }); }} />
      {inputs.rootCacheHitShare < 1 ? (
        <>
          <SliderField idKey="transferUsdPerGiB" label="Delta transfer cost (assumed)" min={0} max={0.05} step={0.001}
            value={inputs.transferUsdPerGiB} display={`$${formatNumber(inputs.transferUsdPerGiB, 3)}/GiB`}
            ariaText={`${formatNumber(inputs.transferUsdPerGiB, 3)} dollars per GiB transferred`}
            onChange={(transferUsdPerGiB) => { patch({ transferUsdPerGiB }); }} />
          <SliderField idKey="transferGiBPerSecond" label="Delta transfer bandwidth (assumed)" min={0.05} max={10} step={0.05}
            value={inputs.transferGiBPerSecond} display={`${formatNumber(inputs.transferGiBPerSecond, 2)} GiB/s`}
            ariaText={`${formatNumber(inputs.transferGiBPerSecond, 2)} GiB per second`}
            onChange={(transferGiBPerSecond) => { patch({ transferGiBPerSecond }); }} />
        </>
      ) : null}
    </>
  );
}

function LocalCostSliders({ inputs, patch }: Slice) {
  return (
    <>
      <SliderField idKey="hostUsdPerSlotHour" label="Host cost per slot-hour (assumed)" min={0} max={0.1} step={0.001}
        value={inputs.hostUsdPerSlotHour} display={`$${formatNumber(inputs.hostUsdPerSlotHour, 3)}/h`}
        ariaText={`${formatNumber(inputs.hostUsdPerSlotHour, 3)} dollars per slot hour`}
        onChange={(hostUsdPerSlotHour) => { patch({ hostUsdPerSlotHour }); }} />
      <SliderField idKey="diskWriteUsdPerGiB" label="Disk write cost (assumed)" min={0} max={0.05} step={0.001}
        value={inputs.diskWriteUsdPerGiB} display={`$${formatNumber(inputs.diskWriteUsdPerGiB, 3)}/GiB`}
        ariaText={`${formatNumber(inputs.diskWriteUsdPerGiB, 3)} dollars per gibibyte written`}
        onChange={(diskWriteUsdPerGiB) => { patch({ diskWriteUsdPerGiB }); }} />
      <SliderField idKey="storageUsdPerGiBMonth" label="Snapshot disk storage (assumed)" min={0} max={0.2} step={0.005}
        value={inputs.storageUsdPerGiBMonth} display={`$${formatNumber(inputs.storageUsdPerGiBMonth, 3)}/GiB-mo`}
        ariaText={`${formatNumber(inputs.storageUsdPerGiBMonth, 3)} dollars per gibibyte month`}
        onChange={(storageUsdPerGiBMonth) => { patch({ storageUsdPerGiBMonth }); }} />
      <SliderField idKey="batchCacheScale" label="Batch cache degradation (sensitivity)" min={0.3} max={1} step={0.05}
        value={inputs.batchCacheScale} display={pct(inputs.batchCacheScale, 0)}
        ariaText={`${pct(inputs.batchCacheScale, 0)} of measured batch cache hits`}
        onChange={(batchCacheScale) => { patch({ batchCacheScale }); }} />
    </>
  );
}

function HostSliders({ inputs, patch }: Slice) {
  return (
    <Cluster gap="normal">
      <SlotSliders inputs={inputs} patch={patch} />
      <VariationSliders inputs={inputs} patch={patch} />
      <AgentSliders inputs={inputs} patch={patch} />
      <ClusterSliders inputs={inputs} patch={patch} />
      <FleetSliders inputs={inputs} patch={patch} />
      <LocalCostSliders inputs={inputs} patch={patch} />
    </Cluster>
  );
}

function LiveSpeedSliders({ inputs, patch }: Slice) {
  return (
    <>
      <SliderField idKey="liveTokensPerSecond" label="Live output speed" min={10} max={400} step={5}
        value={inputs.liveTokensPerSecond} display={`${int(inputs.liveTokensPerSecond)} tok/s`}
        ariaText={`${int(inputs.liveTokensPerSecond)} tokens per second`}
        onChange={(liveTokensPerSecond) => { patch({ liveTokensPerSecond }); }} />
      <SliderField idKey="prefillTokensPerSecond" label="Prefill speed (live)" min={1_000} max={50_000} step={1_000}
        value={inputs.prefillTokensPerSecond} display={`${int(inputs.prefillTokensPerSecond)} tok/s`}
        ariaText={`${int(inputs.prefillTokensPerSecond)} tokens per second`}
        onChange={(prefillTokensPerSecond) => { patch({ prefillTokensPerSecond }); }} />
      <SliderField idKey="liveFixedSeconds" label="Live fixed overhead" min={0} max={30} step={0.5}
        value={inputs.liveFixedSeconds} display={`${formatNumber(inputs.liveFixedSeconds, 1)} s`}
        ariaText={`${formatNumber(inputs.liveFixedSeconds, 1)} seconds`}
        onChange={(liveFixedSeconds) => { patch({ liveFixedSeconds }); }} />
    </>
  );
}

function ToolSliders({ inputs, patch }: Slice) {
  return (
    <>
      <SliderField idKey="freezeRestoreSeconds" label="Time per freeze or restore" min={0.01} max={5} step={0.01}
        value={inputs.freezeRestoreSeconds} display={`${formatNumber(inputs.freezeRestoreSeconds, 2)} s`}
        ariaText={`${formatNumber(inputs.freezeRestoreSeconds, 2)} seconds`}
        onChange={(freezeRestoreSeconds) => { patch({ freezeRestoreSeconds }); }} />
      <SliderField idKey="toolScale" label="Tool time scale" min={0.25} max={3} step={0.05}
        value={inputs.toolScale} display={`${formatNumber(inputs.toolScale, 2)}×`}
        ariaText={`${formatNumber(inputs.toolScale, 2)} times`}
        onChange={(toolScale) => { patch({ toolScale }); }} />
      <SliderField idKey="toolVariance" label="Tool time variance" min={0} max={0.9} step={0.05}
        value={inputs.toolVariance} display={`±${Math.round(inputs.toolVariance * 100)}%`}
        ariaText={`plus or minus ${Math.round(inputs.toolVariance * 100)} percent`}
        onChange={(toolVariance) => { patch({ toolVariance }); }} />
    </>
  );
}

function SpeedSliders({ inputs, patch }: Slice) {
  return (
    <Cluster gap="normal">
      <LiveSpeedSliders inputs={inputs} patch={patch} />
      <ToolSliders inputs={inputs} patch={patch} />
    </Cluster>
  );
}

function WriteChoiceField({ tier, inputs, patch }: { tier: Tier } & Slice) {
  const writes = tier.cache.writes;
  if (writes.length === 0) return <p className="batch-calc-fixed">{tier.label}: no write option pinned.</p>;
  const first = writes[0];
  if (writes.length === 1) return <p className="batch-calc-fixed">{tier.label}: {first.label}.</p>;
  return (
    <SelectField id={`batch-calc-write-${tier.id}`} label={`${tier.label} cache write`}
      value={inputs.cacheWriteIds[tier.id] ?? first.id}
      onChange={(id) => { patch({ cacheWriteIds: { ...inputs.cacheWriteIds, [tier.id]: id } }); }}>
      {writes.map((write) => <option key={write.id} value={write.id}>{write.label}</option>)}
    </SelectField>
  );
}

function WriteChoiceFields({ profile, inputs, patch }: ProfileSlice) {
  return (
    <div>
      <span className="batch-calc-fixed">Cache write option per route</span>
      {profile.tiers.map((tier) => (
        <WriteChoiceField key={tier.id} tier={tier} inputs={inputs} patch={patch} />
      ))}
    </div>
  );
}

function WaitSlider({ tier, inputs, patch }: { tier: Tier } & Slice) {
  const seconds = inputs.tierWaitSeconds[tier.id] ?? tier.typicalWaitSeconds;
  const max = Math.max(60, Math.ceil((tier.typicalWaitSeconds * 2) / 60 / 30) * 30);
  const minutes = seconds / 60;
  return (
    <SliderField idKey={`wait-${tier.id}`} label={`${tier.label} wait (catalog ${duration(tier.typicalWaitSeconds)})`}
      min={1} max={max} step={1} value={minutes} display={`${formatNumber(minutes, 1)} min`}
      ariaText={`${formatNumber(minutes, 1)} minutes`}
      onChange={(value) => { patch({ tierWaitSeconds: { ...inputs.tierWaitSeconds, [tier.id]: value * 60 } }); }} />
  );
}

function TierWaitSliders({ profile, inputs, patch }: ProfileSlice) {
  const tiers = profile.tiers.filter((tier) => tier.typicalWaitSeconds > 0 || tier.freezeWhileWaiting);
  if (tiers.length === 0) return null;
  return (
    <div>
      <span className="batch-calc-fixed">Per-route wait (catalog default shown)</span>
      {tiers.map((tier) => <WaitSlider key={tier.id} tier={tier} inputs={inputs} patch={patch} />)}
    </div>
  );
}

function DeadlineField({ inputs, patch }: Slice) {
  const active = inputs.deadlineSeconds !== null;
  const minutes = inputs.deadlineSeconds === null ? 120 : inputs.deadlineSeconds / 60;
  return (
    <div>
      <span className="batch-calc-fixed">Deadline per workflow run</span>
      <div className="batch-calc-presets">
        <Button type="button" size="sm" variant="outline" aria-pressed={active}
          onClick={() => { patch({ deadlineSeconds: active ? null : 7_200 }); }}>
          {active ? 'Deadline on' : 'Add deadline'}
        </Button>
      </div>
      {active ? (
        <SliderField idKey="deadlineMinutes" label="Deadline" min={1} max={1_440} step={5}
          value={minutes} display={`${formatNumber(minutes, 0)} min`}
          ariaText={`${formatNumber(minutes, 0)} minutes`}
          onChange={(value) => { patch({ deadlineSeconds: value * 60 }); }} />
      ) : null}
    </div>
  );
}

function BatchFields({ profile, inputs, patch }: ProfileSlice) {
  const tier = profile.tiers.find((candidate) => candidate.id === 'batch');
  if (!tier) return null;
  return (
    <div>
      <SliderField idKey="expiryRate" label="Batch expiry rate" min={0} max={0.5} step={0.01}
        value={inputs.expiryRate} display={pct(inputs.expiryRate, 0)} ariaText={pct(inputs.expiryRate, 0)}
        onChange={(expiryRate) => { patch({ expiryRate }); }} />
      {tier.expiredBilling === 'unknown' ? (
        <>
          <SliderField idKey="expiryBilledShare" label="Billed share of expired batch work" min={0} max={1} step={0.05}
            value={inputs.expiryBilledShare} display={pct(inputs.expiryBilledShare, 0)}
            ariaText={pct(inputs.expiryBilledShare, 0)}
            onChange={(expiryBilledShare) => { patch({ expiryBilledShare }); }} />
          <p className="batch-calc-fixed">Expired-job billing is not established for this route; this share is an assumption.</p>
        </>
      ) : (
        <p className="batch-calc-fixed">Expired/unrun batch work is unbilled; completed work is still billable.</p>
      )}
    </div>
  );
}

function RetryFields({ profile, inputs, patch }: ProfileSlice) {
  const hasRetry = profile.tiers.some((tier) => tier.id === 'batch');
  if (!hasRetry) return null;
  return (
    <div>
      <ChoiceRow label="Retry path" options={[{ id: 'live', label: 'Fallback to live' }, { id: 'resubmit', label: 'Resubmit discounted' }]}
        value={inputs.retryPolicy}
        onSelect={(id) => { patch({ retryPolicy: id === 'resubmit' ? 'resubmit' : 'live' }); }} />
      <SliderField idKey="retryCount" label="Retry count" min={0} max={5} step={1}
        value={inputs.retryCount} display={int(inputs.retryCount)} ariaText={`${int(inputs.retryCount)} retries`}
        onChange={(retryCount) => { patch({ retryCount }); }} />
      <SliderField idKey="retryDelaySeconds" label="Retry delay" min={0} max={1_800} step={30}
        value={inputs.retryDelaySeconds} display={`${int(inputs.retryDelaySeconds)} s`}
        ariaText={`${int(inputs.retryDelaySeconds)} seconds`}
        onChange={(retryDelaySeconds) => { patch({ retryDelaySeconds }); }} />
    </div>
  );
}

function ClockField({ profile, inputs, patch }: ProfileSlice) {
  if (profile.clock === undefined) return null;
  return (
    <div>
      <SliderField idKey="offPeakShare" label="Off-peak token spend share" min={0} max={1} step={0.01}
        value={inputs.offPeakShare} display={pct(inputs.offPeakShare, 0)} ariaText={pct(inputs.offPeakShare, 0)}
        onChange={(offPeakShare) => { patch({ offPeakShare }); }} />
      <p className="batch-calc-fixed">
        Share of token spend at {profile.clock.offPeakMultiplier}× off-peak rates (not token count).
      </p>
    </div>
  );
}

function CardDetail({ inputs, patch }: Slice) {
  return (
    <>
      <SliderField idKey="creditPurchaseUsd" label="Credit purchase amount (USD)" min={0} max={1_000} step={5}
        value={inputs.creditPurchaseUsd} display={`$${int(inputs.creditPurchaseUsd)}`}
        ariaText={`${int(inputs.creditPurchaseUsd)} dollars`}
        onChange={(creditPurchaseUsd) => { patch({ creditPurchaseUsd }); }} />
      <p className="batch-calc-fixed">
        {`Fee is max(${pct(OPENROUTER_FEES.cardRate, 1)}, ${usd(OPENROUTER_FEES.cardMinimum)} ÷ purchase); 0 leaves the minimum unamortized.`}
      </p>
    </>
  );
}

function ByokDetail({ inputs, patch }: Slice) {
  return (
    <>
      <SliderField idKey="monthlyByokUsd" label="Monthly list-price spend (USD)" min={0} max={100_000} step={1_000}
        value={inputs.monthlyByokUsd} display={`$${int(inputs.monthlyByokUsd)}`}
        ariaText={`${int(inputs.monthlyByokUsd)} dollars monthly list-price spend`}
        onChange={(monthlyByokUsd) => { patch({ monthlyByokUsd }); }} />
      <p className="batch-calc-fixed">
        {`List-price inference spend, not fees. Free up to $${int(OPENROUTER_FEES.byokFreeMonthly)}/month; ${pct(OPENROUTER_FEES.byokRate, 1)} applies to the amount above it.`}
      </p>
    </>
  );
}

function PaymentDetail({ inputs, patch }: Slice) {
  if (inputs.payment === 'card') return <CardDetail inputs={inputs} patch={patch} />;
  if (inputs.payment === 'byok') return <ByokDetail inputs={inputs} patch={patch} />;
  return null;
}

function OpenRouterFields({ profile, inputs, patch }: ProfileSlice) {
  if (!profile.id.startsWith('openrouter')) return null;
  const fee = feeRateFor(inputs, profile);
  return (
    <div>
      <ChoiceRow label="OpenRouter payment" options={PAYMENT_OPTIONS} value={inputs.payment}
        onSelect={(id) => { patch({ payment: id === 'crypto' ? 'crypto' : id === 'business' ? 'business' : id === 'byok' ? 'byok' : 'card' }); }} />
      <PaymentDetail inputs={inputs} patch={patch} />
      <p className="batch-calc-fixed">
        {`Current fee ${pct(fee, 2)} of API token cost. Card ${pct(OPENROUTER_FEES.cardRate, 1)} (${usd(OPENROUTER_FEES.cardMinimum)} minimum) · crypto ${pct(OPENROUTER_FEES.cryptoRate, 1)} · Business ${pct(OPENROUTER_FEES.businessRate, 1)} · BYOK ${pct(OPENROUTER_FEES.byokRate, 1)} above $${int(OPENROUTER_FEES.byokFreeMonthly)} monthly list spend. Separate from token prices.`}
      </p>
    </div>
  );
}

function HostGroup({ inputs, patch }: Slice) {
  return (
    <fieldset className="batch-calc-group">
      <legend>Host &amp; queue</legend>
      <HostSliders inputs={inputs} patch={patch} />
    </fieldset>
  );
}

function SpeedGroup({ inputs, patch }: Slice) {
  return (
    <fieldset className="batch-calc-group">
      <legend>Speeds &amp; timing</legend>
      <SpeedSliders inputs={inputs} patch={patch} />
    </fieldset>
  );
}

/* Expert-door content, not sections: host and speed detail behind the tune door. */
export function HostSpeedFields(props: Slice) {
  return (
    <>
      <HostGroup {...props} />
      <SpeedGroup {...props} />
    </>
  );
}

function CachePriceDate({ profile, inputs, patch }: ProfileSlice) {
  const dates = [...new Set(profile.tiers.flatMap(({ cache }) => cache.futureWrite ? [cache.futureWrite.effectiveDate] : []))].sort();
  if (dates.length === 0) return null;
  const options = [CATALOG_DATE, ...dates].map((id) => ({ id, label: id }));
  return <ChoiceRow label="Cache write pricing date" value={inputs.pricingDate} options={options}
    onSelect={(pricingDate) => { patch({ pricingDate }); }} />;
}

function WritesWaitsGroup({ profile, inputs, patch }: ProfileSlice) {
  return (
    <fieldset className="batch-calc-group">
      <legend>Cache writes &amp; waits</legend>
      <WriteChoiceFields profile={profile} inputs={inputs} patch={patch} />
      <CachePriceDate profile={profile} inputs={inputs} patch={patch} />
      <TierWaitSliders profile={profile} inputs={inputs} patch={patch} />
    </fieldset>
  );
}

function DeadlineBatchGroup({ profile, inputs, patch }: ProfileSlice) {
  return (
    <fieldset className="batch-calc-group">
      <legend>Deadline &amp; batch</legend>
      <DeadlineField inputs={inputs} patch={patch} />
      <BatchFields profile={profile} inputs={inputs} patch={patch} />
    </fieldset>
  );
}

function RetryGroup({ profile, inputs, patch }: ProfileSlice) {
  return (
    <fieldset className="batch-calc-group">
      <legend>Retries</legend>
      <RetryFields profile={profile} inputs={inputs} patch={patch} />
    </fieldset>
  );
}

function BillingGroup({ profile, inputs, patch }: ProfileSlice) {
  return (
    <fieldset className="batch-calc-group">
      <legend>Clock &amp; fees</legend>
      <ClockField profile={profile} inputs={inputs} patch={patch} />
      <OpenRouterFields profile={profile} inputs={inputs} patch={patch} />
    </fieldset>
  );
}

/* Expert-door content, not a section: writes, waits, deadline, retries and fees. */
export function RoutingFields({ profile, inputs, patch }: ProfileSlice) {
  const billing = profile.clock !== undefined || profile.id.startsWith('openrouter');
  return (
    <>
      <WritesWaitsGroup profile={profile} inputs={inputs} patch={patch} />
      <DeadlineBatchGroup profile={profile} inputs={inputs} patch={patch} />
      <RetryGroup profile={profile} inputs={inputs} patch={patch} />
      {billing ? <BillingGroup profile={profile} inputs={inputs} patch={patch} /> : null}
    </>
  );
}
