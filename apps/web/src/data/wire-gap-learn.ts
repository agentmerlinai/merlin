/* Generic, format-agnostic learning phase for the wire-gap survival model.
   Works on minimal wire turn events (arrival, response end, trigger) from any
   telemetry source. Pure TS with no node:* imports so Merlin runtime and CLI
   training share the exact same feature and labelling code path. */
import {
  addWireGapSample, appendWireGap, compileWireGapModel, emptyWireGapCounts, fineTuneWireGapModelData,
  assertWireTrigger, wireDurationMs, wireIdleGapMs, wireLineageFeatures, wireGapModelFromData,
  type WireGapCounts, type WireGapFeatures, type WireGapModel, type WireGapModelData,
  type WireGapSample, type WireTrigger,
} from './wire-router.ts';

export const DEFAULT_PRIOR_STRENGTH = 5_000;
const DEFAULT_MAX_OPEN_LINEAGES = 50_000;

export type WireTurnEvent = {
  readonly sessionId: string;
  readonly lineageId: string;
  readonly arrivalMs: number;
  readonly responseEndMs: number;
  readonly trigger: WireTrigger;
};

type LineageState = {
  readonly prevResponseEndMs: number;
  readonly lastArrivalMs: number;
  readonly gapsSec: number[];
  readonly turnIndex: number;
  readonly pending: WireGapSample;
  readonly score?: (gapSec: number) => void;
};
type Forecast = (features: WireGapFeatures) => (gapSec: number) => void;

const validateEvent = (ev: WireTurnEvent): void => {
  if (!ev.sessionId || !ev.lineageId) throw new Error('WireTurnEvent requires non-empty sessionId and lineageId');
  assertWireTrigger(ev.trigger);
  wireDurationMs(ev.arrivalMs, ev.responseEndMs);
};

const nextLineageState = (
  ev: WireTurnEvent, prev: LineageState | undefined, priorIdleGapSec: number, forecast?: Forecast,
): LineageState => {
  const turnIndex = prev ? prev.turnIndex + 1 : 0;
  const features = wireLineageFeatures({ trigger: ev.trigger, turnIndex, priorIdleGapSec, pastIdleGapsSec: prev?.gapsSec ?? [] });
  return {
    prevResponseEndMs: ev.responseEndMs, lastArrivalMs: ev.arrivalMs, turnIndex,
    gapsSec: prev ? appendWireGap(prev.gapsSec, priorIdleGapSec) : [],
    pending: { ...features, nextIdleGapSec: null }, score: forecast?.(features),
  };
};

/* Causal sample extractor keyed by (sessionId, lineageId): interleaved sessions
   never cross-flush or mix lineages. A sample is emitted only when its label is
   observable — next arrival on the same lineage (gap) or explicit session close
   / end-of-dataset flush (terminal null). Never labels open tails prematurely. */
export class WireSampleExtractor {
  private readonly sessions = new Map<string, Map<string, LineageState>>();
  private openCount = 0;
  private readonly includeSession?: (sessionId: string) => boolean;

  constructor(opts?: { includeSession?: (sessionId: string) => boolean }) {
    this.includeSession = opts?.includeSession;
  }

  get openLineages(): number {
    return this.openCount;
  }

  observe(ev: WireTurnEvent, forecast?: Forecast): WireGapSample[] {
    validateEvent(ev);
    if (this.includeSession && !this.includeSession(ev.sessionId)) return [];
    let lineages = this.sessions.get(ev.sessionId);
    if (!lineages) {
      lineages = new Map();
      this.sessions.set(ev.sessionId, lineages);
    }
    const prev = lineages.get(ev.lineageId);
    const gap = prev ? wireIdleGapMs(prev.lastArrivalMs, prev.prevResponseEndMs, ev.arrivalMs) / 1000 : 0;
    lineages.set(ev.lineageId, nextLineageState(ev, prev, gap, forecast));
    if (!prev) this.openCount += 1;
    prev?.score?.(gap);
    return prev ? [{ ...prev.pending, nextIdleGapSec: gap }] : [];
  }

  closeSession(sessionId: string): WireGapSample[] {
    const lineages = this.sessions.get(sessionId);
    if (!lineages) return [];
    this.sessions.delete(sessionId);
    this.openCount -= lineages.size;
    return [...lineages.values()].map(p => p.pending);
  }

  flushAll(): WireGapSample[] {
    const out: WireGapSample[] = [];
    for (const sessionId of [...this.sessions.keys()].sort()) out.push(...this.closeSession(sessionId));
    return out;
  }

  /* Evicts oldest open lineages WITHOUT labelling them terminal (no lookahead
     or fabricated session ends). Returns evicted count for explicit metrics. */
  enforceLineageCap(maxOpenLineages: number): number {
    if (!Number.isSafeInteger(maxOpenLineages) || maxOpenLineages < 0) throw new Error(`Invalid lineage cap ${maxOpenLineages}`);
    if (this.openCount <= maxOpenLineages) return 0;
    const refs: { sid: string; lid: string; ms: number }[] = [];
    for (const [sid, lineages] of this.sessions) {
      for (const [lid, p] of lineages) refs.push({ sid, lid, ms: p.lastArrivalMs });
    }
    refs.sort((a, b) => a.ms - b.ms || a.sid.localeCompare(b.sid) || a.lid.localeCompare(b.lid));
    const drop = this.openCount - maxOpenLineages;
    for (let i = 0; i < drop; i += 1) this.removeLineage(refs[i].sid, refs[i].lid);
    return drop;
  }

  private removeLineage(sid: string, lid: string): void {
    const lineages = this.sessions.get(sid);
    if (!lineages) throw new Error('No session for evicted lineage');
    lineages.delete(lid);
    this.openCount -= 1;
    if (lineages.size === 0) this.sessions.delete(sid);
  }
}

/* Fixed probe horizons (seconds) for online expert Brier scoring on gaps
   whose length has actually been observed (never on censored terminal nulls). */
const EXPERT_PROBE_HORIZONS_SEC = [15, 60, 300, 1_800] as const;
const EXPERT_LOGIT_MIN = -4;
const EXPERT_LOGIT_MAX = 4;

/* Retain four gradients, not a compiled model per open lineage. Interleaved
   observations cannot change the expert predictions or weight we served. */
const brierGradient = (model: WireGapModel, f: WireGapFeatures, w: number) => {
  const full = model.distribution(f), marginal = model.distribution(f.trigger);
  const probes = EXPERT_PROBE_HORIZONS_SEC.map(h => {
    const m = marginal.survival(h), delta = full.survival(h) - m;
    return { h, prediction: m + w * delta, derivative: 2 * w * (1 - w) * delta };
  });
  return (gap: number) => probes.reduce((sum, p) => sum + p.derivative * (p.prediction - Number(gap >= p.h)), 0);
};

/* Incremental installation fine-tuner starting from the baked prior. Only
   committed, fully labelled samples update local counts; decisions read an
   immutable compiled snapshot swapped atomically when counts change. Also
   learns a causal online blend between the full-backoff expert and the
   trigger-marginal expert (APP-style expert hedge over survival curves). */
export class OnlineWireGapLearner {
  private readonly local: WireGapCounts = emptyWireGapCounts();
  private readonly extractor = new WireSampleExtractor();
  private readonly priorStrength: number;
  private readonly maxOpenLineages: number;
  private readonly expertLearningRate: number;
  private dirty = true;
  private cachedData: WireGapModelData | null = null;
  private cachedModel: WireGapModel | null = null;
  private sampleCount = 0;
  private evictedCount = 0;
  private expertLogit = 0;
  private readonly priorData: WireGapModelData;

  constructor(priorData: WireGapModelData, opts?: { priorStrength?: number; maxOpenLineages?: number; expertLearningRate?: number }) {
    this.priorData = priorData;
    wireGapModelFromData(priorData);
    this.priorStrength = opts?.priorStrength ?? DEFAULT_PRIOR_STRENGTH;
    this.maxOpenLineages = opts?.maxOpenLineages ?? DEFAULT_MAX_OPEN_LINEAGES;
    this.extractor.enforceLineageCap(this.maxOpenLineages);
    this.expertLearningRate = opts?.expertLearningRate ?? 2;
    if (!Number.isFinite(this.expertLearningRate) || this.expertLearningRate <= 0) {
      throw new Error(`expertLearningRate must be finite > 0, got ${this.expertLearningRate}`);
    }
  }

  get stats(): { readonly localSamples: number; readonly evictedUnlabelled: number; readonly openLineages: number; readonly fullExpertWeight: number } {
    return {
      localSamples: this.sampleCount, evictedUnlabelled: this.evictedCount, openLineages: this.extractor.openLineages,
      fullExpertWeight: 1 / (1 + Math.exp(-this.expertLogit)),
    };
  }

  observe(ev: WireTurnEvent): void {
    this.absorb(this.extractor.observe(ev, f => this.forecast(f)));
    if (this.extractor.openLineages > this.maxOpenLineages) {
      this.evictedCount += this.extractor.enforceLineageCap(this.maxOpenLineages);
    }
  }

  closeSession(sessionId: string): void {
    this.absorb(this.extractor.closeSession(sessionId));
  }

  flushAll(): void {
    this.absorb(this.extractor.flushAll());
  }

  modelSnapshot(): WireGapModel {
    const data = this.dataSnapshot();
    if (!this.cachedModel) this.cachedModel = compileWireGapModel(data.counts, data.config);
    return this.cachedModel;
  }

  expertBlendedModelSnapshot(): WireGapModel {
    const { counts, config } = this.dataSnapshot();
    return compileWireGapModel(counts, config, this.stats.fullExpertWeight);
  }

  dataSnapshot(): WireGapModelData {
    if (this.dirty || !this.cachedData) {
      this.cachedData = fineTuneWireGapModelData(this.priorData, this.local, { priorStrength: this.priorStrength });
      this.cachedModel = null;
      this.dirty = false;
    }
    return this.cachedData;
  }

  private absorb(samples: readonly WireGapSample[]): void {
    if (samples.length === 0) return;
    for (const sample of samples) addWireGapSample(this.local, sample);
    this.sampleCount += samples.length;
    this.dirty = true;
  }

  private forecast(f: WireGapFeatures) {
    const gradient = brierGradient(this.modelSnapshot(), f, this.stats.fullExpertWeight);
    return (gap: number) => {
      const next = this.expertLogit - this.expertLearningRate * gradient(gap);
      this.expertLogit = Math.max(EXPERT_LOGIT_MIN, Math.min(EXPERT_LOGIT_MAX, next));
    };
  }
}
