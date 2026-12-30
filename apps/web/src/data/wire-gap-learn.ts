/* Generic, format-agnostic learning phase for the wire-gap survival model.
   Works on minimal wire turn events (arrival, response end, trigger) from any
   telemetry source. Pure TS with no node:* imports so Merlin runtime and CLI
   training share the exact same feature and labelling code path. */
import {
  GAP_WINDOW, addWireGapSample, compileWireGapModel, emptyWireGapCounts, fineTuneWireGapModelData,
  wireGapFeatures, type WireGapCounts, type WireGapModel, type WireGapModelData,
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
  readonly pending: WireGapSample;
};

const validateEvent = (ev: WireTurnEvent): void => {
  if (!ev.sessionId || !ev.lineageId) throw new Error('WireTurnEvent requires non-empty sessionId and lineageId');
  if (ev.trigger !== 'user' && ev.trigger !== 'tool') throw new Error(`invalid WireTurnEvent trigger '${ev.trigger}'`);
  if (!Number.isFinite(ev.arrivalMs) || !Number.isFinite(ev.responseEndMs)) {
    throw new Error(`WireTurnEvent timestamps must be finite (${ev.sessionId}/${ev.lineageId})`);
  }
};

const gapSecBetween = (ev: WireTurnEvent, prev: LineageState | undefined): number =>
  prev ? Math.max(0, (ev.arrivalMs - prev.prevResponseEndMs) / 1_000) : 0;

/* Feature context matches runWirePolicy: priorIdleGapSec is the gap just before
   this arrival; pastIdleGapsSec holds completed idle gaps before it. */
const nextLineageState = (ev: WireTurnEvent, prev: LineageState | undefined): LineageState => {
  const priorIdleGapSec = gapSecBetween(ev, prev);
  const f = wireGapFeatures({
    trigger: ev.trigger, priorIdleGapSec, pastIdleGapsSec: prev?.gapsSec ?? [],
  });
  const gapsSec = prev ? [...prev.gapsSec.slice(-(GAP_WINDOW - 1)), priorIdleGapSec] : [];
  return {
    prevResponseEndMs: ev.responseEndMs,
    lastArrivalMs: ev.arrivalMs,
    gapsSec,
    pending: { trigger: f.trigger, priorGapBand: f.priorGapBand, cadenceBand: f.cadenceBand, nextIdleGapSec: null },
  };
};

const withGap = (s: WireGapSample, nextIdleGapSec: number | null): WireGapSample => ({ ...s, nextIdleGapSec });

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

  observe(ev: WireTurnEvent): WireGapSample[] {
    validateEvent(ev);
    if (this.includeSession && !this.includeSession(ev.sessionId)) return [];
    let lineages = this.sessions.get(ev.sessionId);
    if (!lineages) {
      lineages = new Map();
      this.sessions.set(ev.sessionId, lineages);
    }
    const prev = lineages.get(ev.lineageId);
    const emitted = prev ? [withGap(prev.pending, gapSecBetween(ev, prev))] : [];
    if (!prev) this.openCount += 1;
    lineages.set(ev.lineageId, nextLineageState(ev, prev));
    return emitted;
  }

  closeSession(sessionId: string): WireGapSample[] {
    const lineages = this.sessions.get(sessionId);
    if (!lineages) return [];
    this.sessions.delete(sessionId);
    this.openCount -= lineages.size;
    return [...lineages.values()].map((p) => withGap(p.pending, null));
  }

  flushAll(): WireGapSample[] {
    const out: WireGapSample[] = [];
    for (const sessionId of [...this.sessions.keys()].sort()) out.push(...this.closeSession(sessionId));
    return out;
  }

  /* Evicts oldest open lineages WITHOUT labelling them terminal (no lookahead
     or fabricated session ends). Returns evicted count for explicit metrics. */
  enforceLineageCap(maxOpenLineages: number): number {
    if (maxOpenLineages < 0) throw new Error(`maxOpenLineages must be >= 0, got ${maxOpenLineages}`);
    if (this.openCount <= maxOpenLineages) return 0;
    const refs: { sid: string; lid: string; ms: number }[] = [];
    for (const [sid, lineages] of this.sessions) {
      for (const [lid, p] of lineages) refs.push({ sid, lid, ms: p.lastArrivalMs });
    }
    refs.sort((a, b) => a.ms - b.ms || a.sid.localeCompare(b.sid) || a.lid.localeCompare(b.lid));
    const drop = this.openCount - maxOpenLineages;
    for (let i = 0; i < drop; i += 1) this.removeLineage(refs[i]!.sid, refs[i]!.lid);
    return drop;
  }

  private removeLineage(sid: string, lid: string): void {
    const lineages = this.sessions.get(sid)!;
    lineages.delete(lid);
    this.openCount -= 1;
    if (lineages.size === 0) this.sessions.delete(sid);
  }
}

/* Incremental installation fine-tuner starting from the baked prior. Only
   committed, fully labelled samples update local counts; decisions read an
   immutable compiled snapshot swapped atomically when counts change. */
export class OnlineWireGapLearner {
  private readonly local: WireGapCounts = emptyWireGapCounts();
  private readonly extractor = new WireSampleExtractor();
  private readonly priorStrength: number;
  private readonly maxOpenLineages: number;
  private dirty = true;
  private cachedData: WireGapModelData | null = null;
  private cachedModel: WireGapModel | null = null;
  private sampleCount = 0;
  private evictedCount = 0;
  private readonly priorData: WireGapModelData;

  constructor(priorData: WireGapModelData, opts?: { priorStrength?: number; maxOpenLineages?: number }) {
    this.priorData = priorData;
    this.priorStrength = opts?.priorStrength ?? DEFAULT_PRIOR_STRENGTH;
    this.maxOpenLineages = opts?.maxOpenLineages ?? DEFAULT_MAX_OPEN_LINEAGES;
  }

  get stats(): { readonly localSamples: number; readonly evictedUnlabelled: number; readonly openLineages: number } {
    return { localSamples: this.sampleCount, evictedUnlabelled: this.evictedCount, openLineages: this.extractor.openLineages };
  }

  observe(ev: WireTurnEvent): void {
    this.absorb(this.extractor.observe(ev));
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
    for (const s of samples) addWireGapSample(this.local, s);
    this.sampleCount += samples.length;
    this.dirty = true;
  }
}
