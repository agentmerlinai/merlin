/* node --import tsx scripts/calibrate-wire-model.ts --fi16=DIR --pi-local=DIR
   Score gaps, not bills. These probes do not assume any cache was present. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  addWireGapSample, compileWireGapModel, DEFAULT_PRIOR_N, emptyWireGapCounts,
  WIRE_GAP_SCHEMA_VERSION, WIRE_TURN_BAND_EDGES, wireGapBandOf, wireGapModelToData,
  type WireGapModel, type WireGapSample,
} from '../apps/web/src/data/wire-router.ts';
import { sessionInTrain } from './lib/wire-telemetry-io.ts';
import { sha256, slices, sourceOf, type Paths, type Slice } from './oxford-replay.ts';
import { forEachWireSample, mergeSourceOverlapGuard } from './train-wire-model.ts';

const tailStart = 43_200;
const tailHours = [13, 15, 18, 21, 24, 30, 36, 48, 72, 96, 120];
const lifetimes = [285, 1785, 3585, 43185, 86400];
const targets = Object.keys(slices) as Slice[];
const sampleSet = () => ({ test: [] as WireGapSample[], developmentTail: [] as WireGapSample[] });
type SampleSet = ReturnType<typeof sampleSet>;

const fit = async (source: keyof Paths, path: string, seen: Map<string, Set<string>>) => {
  const counts = emptyWireGapCounts(), samples = new Map<Slice, SampleSet>();
  let tailCount = 0, excess = 0;
  const { sessionIds } = await forEachWireSample(path, 'all', (s, id, harness) => {
    addWireGapSample(counts, s);
    const gap = s.nextIdleGapSec ?? 0;
    if (gap >= tailStart) { tailCount++; excess += gap - tailStart; }
    const slice = targets.find(k => sourceOf(k) === source && (slices[k] === '*' || slices[k] === harness));
    if (!slice) return;
    const set = samples.get(slice) ?? sampleSet();
    samples.set(slice, set);
    if (!sessionInTrain(id)) set.test.push(s);
    else if (gap >= tailStart) set.developmentTail.push(s);
  });
  mergeSourceOverlapGuard(seen, source, sessionIds, false);
  if (!excess) throw new Error(`No observations beyond ${tailStart}s for ${source}`);
  const { schemaVersion, config, counts: sorted } = wireGapModelToData(counts, { priorN: DEFAULT_PRIOR_N }, { createdAt: '', split: 'all', sources: [] });
  const fold = { source, modelSha256: sha256({ schemaVersion, config, counts: sorted }), tailCount, meanExcessSec: excess / tailCount };
  return { samples, model: compileWireGapModel(counts), fold };
};
type Fit = Awaited<ReturnType<typeof fit>>;

const score = () => ({ n: 0, actual: 0, predicted: 0, brier: 0 });
type Score = ReturnType<typeof score>;
const record = (s: Score, actual: boolean, predicted: number) => {
  s.n++;
  s.actual += Number(actual);
  s.predicted += predicted;
  s.brier += (predicted - Number(actual)) ** 2;
};
const summarize = (s: Score) => {
  if (!s.n) return null;
  const { n } = s;
  return { n, actual: s.actual / n, predicted: s.predicted / n, brier: s.brier / n };
};

const ageOf = (s: WireGapSample) => {
  if (s.turnIndex === undefined) throw new Error('Lineage age required');
  return s.turnIndex;
};
const lawOf = (m: WireGapModel, s: WireGapSample) => m.distribution(ageOf(s) ? s : s.trigger);
const evaluate = (model: WireGapModel, test: WireGapSample[]) => {
  const exit = score(), bands = [0, ...WIRE_TURN_BAND_EDGES].map(score), expiry = lifetimes.map(score);
  for (const s of test) {
    const age = ageOf(s), gap = s.nextIdleGapSec;
    const prediction = model.terminalProbability(s.trigger, age);
    record(exit, gap === null, prediction);
    record(bands[wireGapBandOf(age, WIRE_TURN_BAND_EDGES)], gap === null, prediction);
    if (gap === null) continue;
    const law = lawOf(model, s);
    lifetimes.forEach((t, i) => record(expiry[i], gap >= t, law.survival(t)));
  }
  return { exit: summarize(exit), exitByAge: bands.map(summarize), expiry: expiry.map(summarize) };
};

/* Conditional scoring is sensitive to tail shape even though <0.1% of
   observations reach 12h. Use the same opposite-source fold for both. */
const compareTail = (prior: Fit, samples: WireGapSample[]) => {
  let empirical = 0, exponential = 0, n = 0;
  for (const s of samples) {
    const gap = s.nextIdleGapSec;
    if (gap === null || gap < tailStart) continue;
    const law = lawOf(prior.model, s), atStart = law.survival(tailStart);
    if (!atStart) throw new Error('No support at tail threshold');
    n++;
    for (const h of tailHours) {
      const t = h * 3600, actual = Number(gap >= t);
      empirical += (law.survival(t) / atStart - actual) ** 2;
      exponential += (Math.exp(-(t - tailStart) / prior.fold.meanExcessSec) - actual) ** 2;
    }
  }
  const probes = n * tailHours.length;
  return n ? { n, empiricalBrier: empirical / probes, exponentialBrier: exponential / probes } : null;
};

const summarizeFold = (target: Fit, prior: Fit) => {
  const sets = [...target.samples.values()];
  const test = sets.flatMap(set => set.test);
  return {
    prior: prior.fold, ...evaluate(prior.model, test),
    slices: Object.fromEntries([...target.samples].map(([key, set]) => [key, evaluate(prior.model, set.test)])),
    tail: { development: compareTail(prior, sets.flatMap(set => set.developmentTail)), test: compareTail(prior, test) },
  };
};

export const calibrateWireModel = async (paths: Paths) => {
  const seen = new Map<string, Set<string>>();
  const fi = await fit('fi16', paths.fi16, seen), pi = await fit('pi-local', paths['pi-local'], seen);
  return {
    schemaVersion: WIRE_GAP_SCHEMA_VERSION, split: 'LODO all opposite; test = !sessionInTrain',
    context: 'trigger at age 0, observed features thereafter; expiry conditional on continuation',
    ages: [0, ...WIRE_TURN_BAND_EDGES], lifetimesSec: lifetimes,
    tail: { conditionalAtSec: tailStart, probeHours: tailHours, fit: 'pooled exponential MLE on excess' },
    fi16: summarizeFold(fi, pi), 'pi-local': summarizeFold(pi, fi),
  };
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const string = { type: 'string' } as const;
  const { values } = parseArgs({ options: { fi16: string, 'pi-local': string, out: string } });
  const { fi16, 'pi-local': local } = values;
  if (!fi16 || !local) throw new Error('Required: --fi16=DIR --pi-local=DIR');
  const report = await calibrateWireModel({ fi16, 'pi-local': local });
  const out = values.out ?? fileURLToPath(new URL('../apps/web/src/data/oxford-results/calibration.json', import.meta.url));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(report, (_, x: unknown) => typeof x === 'number' ? Number(x.toPrecision(9)) : x) + '\n');
}
