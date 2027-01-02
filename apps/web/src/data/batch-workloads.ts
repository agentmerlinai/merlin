/* Batch workload facts and shared math: step templates, hardware, simulation
   constants, snapshot cost, and Poisson sizing. This module owns
   no provider pricing — route/tier/price facts live in batch-catalog.ts.

   Token and cache columns on Step are MEASURED values from the workload
   trace: liveCache/batchCache are measured cache-read shares, newTokenShare
   is the measured default write share. No cache share is assumed anywhere:
   estimated mode consumes per-step predictions fitted on actual traffic
   (prefixShare/liveCacheSd/slackQuantiles are caller-supplied observations). */

export type WorkloadId = 'triage' | 'documentation' | 'code-review' | 'tests' | 'migration';

/* Fitted slack quantile grid [p10, p25, p50, p75, p90] in seconds to the
   next interactive deadline; the estimator interpolates P(slack >= need). */
export type SlackQuantiles = readonly [number, number, number, number, number];

export type Workload = { readonly id: WorkloadId; readonly label: string };

export type Step = {
  readonly id: string;
  readonly workload: WorkloadId;
  readonly label: string;
  /* Per-turn input tokens (aggregated across the workload's turns). */
  readonly inputTokens: number;
  readonly outputTokens: number;
  /* Measured cache-read share on slot-occupied tiers (live). */
  readonly liveCache: number;
  /* Measured cache-read share on freeze tiers (batch, background). */
  readonly batchCache: number;
  /* Default NEW-token write share; the estimator's writeShare input may
     override it. Written tokens are capped at uncached input. */
  readonly newTokenShare: number;
  readonly toolSeconds: number;
  /* Estimated mode (optional): eligible reusable-prefix share of input.
     Absent = no prefix estimate; the estimator falls back to direct shares. */
  readonly prefixShare?: number;
  /* Estimated mode: standard deviation of the live/batch cache-read share. */
  readonly liveCacheSd?: number;
  readonly batchCacheSd?: number;
  /* Estimated mode: written share of input per TTL class id
     ('5m' | '1h' | '30m' | '12h' | 'implicit'). Each class is priced at
     its own catalog write multiplier. */
  readonly writeSharesByClass?: Readonly<Partial<Record<string, number>>>;
  /* Slack quantiles [p10, p25, p50, p75, p90] in seconds to the next
     interactive deadline; absent = deadline feasibility is the caller's rule. */
  readonly slackQuantiles?: SlackQuantiles;
};

export const WORKLOADS: readonly Workload[] = [
  { id: 'triage', label: 'Triage' },
  { id: 'documentation', label: 'Documentation' },
  { id: 'code-review', label: 'Code review' },
  { id: 'tests', label: 'Test generation and repair' },
  { id: 'migration', label: 'Migration and repair' },
];

/* Inputs are per-turn tokens. Cache columns are fractions of input read from
   cache. Tool time is seconds per turn. newTokenShare derivations: cold
   first steps write 10-15% new tokens; warm loop/repair steps append ~2%
   (TraceLab: append ~875 vs prefix ~119K). */
export const STEPS: readonly Step[] = [
  { id: 'triage', workload: 'triage', label: 'Triage', inputTokens: 12_000, outputTokens: 400, liveCache: 0.2, batchCache: 0.15, newTokenShare: 0.12, toolSeconds: 0 },
  { id: 'documentation', workload: 'documentation', label: 'Documentation', inputTokens: 30_000, outputTokens: 4_000, liveCache: 0.3, batchCache: 0.25, newTokenShare: 0.1, toolSeconds: 20 },
  { id: 'code-review', workload: 'code-review', label: 'Code review', inputTokens: 90_000, outputTokens: 2_000, liveCache: 0.85, batchCache: 0.35, newTokenShare: 0.02, toolSeconds: 0 },
  { id: 'generate-tests', workload: 'tests', label: 'Generate tests', inputTokens: 35_000, outputTokens: 6_000, liveCache: 0.35, batchCache: 0.3, newTokenShare: 0.08, toolSeconds: 60 },
  { id: 'repair-tests', workload: 'tests', label: 'Repair tests', inputTokens: 50_000, outputTokens: 1_000, liveCache: 0.9, batchCache: 0.2, newTokenShare: 0.02, toolSeconds: 0 },
  { id: 'analyze-migration', workload: 'migration', label: 'Analyze migration', inputTokens: 45_000, outputTokens: 1_000, liveCache: 0.4, batchCache: 0.3, newTokenShare: 0.1, toolSeconds: 20 },
  { id: 'implement-migration', workload: 'migration', label: 'Implement migration', inputTokens: 65_000, outputTokens: 6_000, liveCache: 0.7, batchCache: 0.5, newTokenShare: 0.05, toolSeconds: 90 },
  { id: 'repair-migration', workload: 'migration', label: 'Repair migration', inputTokens: 80_000, outputTokens: 1_000, liveCache: 0.9, batchCache: 0.2, newTokenShare: 0.02, toolSeconds: 0 },
];

export const SIMULATION = {
  tasksPerWorkload: 1_000,
  /* Suspend+restore cost at the 128 MiB snapshot reference; scales linearly. */
  suspendRestoreCost: 0.001,
  suspendReferenceMiB: 128,
} as const;

/* Modelled Linux reference host. Each per-OS microVM backend (Linux/KVM, macOS Virtualization.framework) measures its own sizes; the calculator exposes them as inputs. */
export const HARDWARE = {
  activeSlots: 50,
  activeVmMiB: 512,
  suspendedVmKiB: 64,
  snapshotMiB: 128,
  liveOverheadSeconds: 5,
  tokensPerSecond: 100,
} as const;

export const suspendCostFor = (snapshotMiB: number): number =>
  SIMULATION.suspendRestoreCost * snapshotMiB / SIMULATION.suspendReferenceMiB;

/* Poisson-style sizing: mean + 3*sqrt(mean) jobs (Little-based, one-sided
   tail allowance). */
export const sizingJobs = (meanJobs: number): number => meanJobs + 3 * Math.sqrt(Math.max(0, meanJobs));

export const formatUsd = (value: number): string => `$${value.toFixed(2)}`;
export const formatSignedUsd = (value: number, digits = 2): string => {
  if (Math.abs(value) < 1e-9) return `$${(0).toFixed(digits)}`;
  return `${value < 0 ? '-' : '+'}$${Math.abs(value).toFixed(digits)}`;
};
export const formatPercent = (fraction: number, digits = 1): string => `${(fraction * 100).toFixed(digits)}%`;
export const formatSignedPercent = (fraction: number, digits = 1): string =>
  `${fraction > 0 ? '+' : ''}${formatPercent(fraction, digits)}`;
export const formatNumber = (value: number, digits = 1): string => value.toFixed(digits);
export const formatCoeff = (value: number): string => value.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
