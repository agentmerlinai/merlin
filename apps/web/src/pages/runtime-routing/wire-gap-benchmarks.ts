/* Verified zero-shot LODO replay results for wire-gap vs fixed baselines.
   Single source of truth: summary.json of schema-v2 engine runs
   (run IDs p2-prog-{b600,3h}-{slice}, pricing 2026-12-29, turn-indexed exit
   hazard + rollout feature progression, margin 0.02, kappa 0.2, priorN 50)
   and kappa sensitivity OpenAI 3h runs at kappa = 0, 0.3, 1.0 on the same
   same schema-v2 engine. Fold prior sha256s in PRIOR_BY_SLICE. Per-cell tuples are
   [allPct, testPct, tokenHitRate, meanSessionWallHours] rounded to 6 decimals;
   all means and ranges are reduced from rows here, never re-typed by hand. */

export type WireScenarioId = 'b600' | '3h';
export type WireSliceId = 'cc-fi16' | 'codex-fi16' | 'pi-fi16' | 'pi-local';
export type WireBenchmarkPolicy = 'batch-default' | 'wire-gap';

type CellTuple = readonly [number, number, number, number];

export type WireBenchmarkCell = {
  readonly savingsAllPct: number;
  readonly savingsTestPct: number;
  readonly hitRate: number;
  readonly meanWallHours: number;
};

export type WireBenchmarkRow = {
  readonly scenario: WireScenarioId;
  readonly slice: WireSliceId;
  readonly sliceLabel: string;
  readonly harness: string;
  readonly profileId: string;
  readonly turns: number;
  readonly priorSource: string;
  readonly priorSha256: string;
  readonly liveDefault: WireBenchmarkCell;
  readonly batchDefault: WireBenchmarkCell;
  readonly wireGap: WireBenchmarkCell;
};

export const cellOf = ([savingsAllPct, savingsTestPct, hitRate, meanWallHours]: CellTuple): WireBenchmarkCell => ({
  savingsAllPct, savingsTestPct, hitRate, meanWallHours,
});

export const WIRE_BENCHMARK_PRICING_DATE = '2026-12-29';
export const WIRE_BENCHMARK_PRIOR_N = 50;

export const WIRE_SLICE_ORDER: readonly WireSliceId[] = ['cc-fi16', 'codex-fi16', 'pi-fi16', 'pi-local'];
export const WIRE_SLICE_LABELS: Record<WireSliceId, string> = {
  'cc-fi16': 'Claude Code (FI16)',
  'codex-fi16': 'Codex (FI16)',
  'pi-fi16': 'Pi (FI16)',
  'pi-local': 'Pi (local installation)',
};
export const WIRE_HARNESS_BY_SLICE: Record<WireSliceId, string> = {
  'cc-fi16': 'claude-code',
  'codex-fi16': 'codex',
  'pi-fi16': 'pi',
  'pi-local': 'all harnesses in local Pi log',
};

export const WIRE_PROFILE_LABELS: Record<string, string> = {
  'openai-gpt-6.3-astra': 'OpenAI · GPT-6.3 Astra',
  'anthropic-sonnet-5.6': 'Anthropic · Claude Sonnet 5.6',
  'gemini-carbon': 'Google · Gemini Carbon',
};

type RawRow = readonly [WireScenarioId, WireSliceId, string, number, CellTuple, CellTuple, CellTuple];

const PRIOR_BY_SLICE: Record<WireSliceId, { source: string; sha256: string }> = {
  'cc-fi16': { source: 'pi-only.json (schema v2, trained on local Pi only)', sha256: 'fe02b1c0de570b331f02513debd01a63ec8de41d3f45759c553af1555fa62657' },
  'codex-fi16': { source: 'pi-only.json (schema v2, trained on local Pi only)', sha256: 'fe02b1c0de570b331f02513debd01a63ec8de41d3f45759c553af1555fa62657' },
  'pi-fi16': { source: 'pi-only.json (schema v2, trained on local Pi only)', sha256: 'fe02b1c0de570b331f02513debd01a63ec8de41d3f45759c553af1555fa62657' },
  'pi-local': { source: 'fi16-only.json (schema v2, trained on FI16 only)', sha256: '2aeb49a3db75eaa2bae22caf4b517624ae20df7c2d921d0251b8f7f6646af658' },
};

const RAW: readonly RawRow[] = [
  ['b600', 'cc-fi16', 'openai-gpt-6.3-astra', 64026, [0.000000, 0.000000, 0.932631, 1.460927], [49.860225, 49.189212, 0.932557, 12.142609], [51.283431, 49.888822, 0.936654, 12.137938]],
  ['b600', 'cc-fi16', 'anthropic-sonnet-5.6', 64026, [0.000000, 0.000000, 0.918505, 1.460927], [-285.890553, -368.478481, 0.000000, 12.142609], [33.522144, 29.470517, 0.921285, 4.191325]],
  ['b600', 'cc-fi16', 'gemini-carbon', 64026, [0.000000, 0.000000, 0.923710, 1.460927], [49.994550, 49.994502, 0.923694, 12.142609], [49.994550, 49.994502, 0.923694, 12.142609]],
  ['b600', 'codex-fi16', 'openai-gpt-6.3-astra', 64093, [0.000000, 0.000000, 0.956146, 1.803665], [47.592872, 47.836451, 0.950860, 15.803884], [51.397464, 51.775356, 0.959969, 15.803884]],
  ['b600', 'codex-fi16', 'anthropic-sonnet-5.6', 64093, [0.000000, 0.000000, 0.944189, 1.803665], [-347.119402, -316.107821, 0.000000, 15.803884], [22.993879, 23.919317, 0.945022, 3.806505]],
  ['b600', 'codex-fi16', 'gemini-carbon', 64093, [0.000000, 0.000000, 0.941718, 1.803665], [50.000000, 50.000000, 0.941718, 15.803884], [50.000000, 50.000000, 0.941718, 15.803884]],
  ['b600', 'pi-fi16', 'openai-gpt-6.3-astra', 311221, [0.000000, 0.000000, 0.975384, 4.023818], [47.895562, 46.883428, 0.972252, 37.041111], [52.063770, 52.186520, 0.978595, 37.029441]],
  ['b600', 'pi-fi16', 'anthropic-sonnet-5.6', 311221, [0.000000, 0.000000, 0.958226, 4.023818], [-462.704953, -417.226448, 0.000000, 37.041111], [27.018092, 30.028838, 0.961750, 8.485626]],
  ['b600', 'pi-fi16', 'gemini-carbon', 311221, [0.000000, 0.000000, 0.969385, 4.023818], [49.986251, 49.993494, 0.969358, 37.041111], [49.986251, 49.993494, 0.969358, 37.041111]],
  ['b600', 'pi-local', 'openai-gpt-6.3-astra', 525595, [0.000000, 0.000000, 0.964528, 1.382067], [46.466821, 48.069169, 0.957687, 8.056861], [51.156368, 51.069697, 0.968684, 8.056861]],
  ['b600', 'pi-local', 'anthropic-sonnet-5.6', 525595, [0.000000, 0.000000, 0.944875, 1.382067], [-310.846308, -317.534914, 0.000000, 8.056861], [25.680528, 24.256770, 0.948699, 3.519487]],
  ['b600', 'pi-local', 'gemini-carbon', 525595, [0.000000, 0.000000, 0.953038, 1.382067], [49.998944, 50.000000, 0.953035, 8.056861], [49.999885, 50.000000, 0.953038, 8.056846]],
  ['3h', 'cc-fi16', 'openai-gpt-6.3-astra', 64026, [0.000000, 0.000000, 0.932631, 1.460927], [-353.772404, -501.402201, 0.000000, 193.731198], [11.666377, 6.523252, 0.930042, 11.598065]],
  ['3h', 'cc-fi16', 'anthropic-sonnet-5.6', 64026, [0.000000, 0.000000, 0.918505, 1.460927], [-285.890553, -368.478481, 0.000000, 193.731198], [30.570614, 26.505435, 0.925965, 16.764231]],
  ['3h', 'cc-fi16', 'gemini-carbon', 64026, [0.000000, 0.000000, 0.923710, 1.460927], [50.542805, 49.827924, 0.925295, 193.731198], [50.553992, 49.866959, 0.925328, 193.710527]],
  ['3h', 'codex-fi16', 'openai-gpt-6.3-astra', 64093, [0.000000, 0.000000, 0.956146, 1.803665], [-394.557772, -353.026707, 0.000000, 253.807597], [2.634344, 3.816564, 0.950671, 11.059235]],
  ['3h', 'codex-fi16', 'anthropic-sonnet-5.6', 64093, [0.000000, 0.000000, 0.944189, 1.803665], [-347.119402, -316.107821, 0.000000, 253.807597], [21.313174, 22.678500, 0.950435, 11.947833]],
  ['3h', 'codex-fi16', 'gemini-carbon', 64093, [0.000000, 0.000000, 0.941718, 1.803665], [49.423012, 49.341644, 0.940126, 253.807597], [49.557458, 49.405696, 0.940497, 253.622014]],
  ['3h', 'pi-fi16', 'openai-gpt-6.3-astra', 311221, [0.000000, 0.000000, 0.975384, 4.023818], [-619.609151, -590.780060, 0.000000, 598.335085], [3.917266, 3.197338, 0.967990, 31.532411]],
  ['3h', 'pi-fi16', 'anthropic-sonnet-5.6', 311221, [0.000000, 0.000000, 0.958226, 4.023818], [-462.704953, -417.226448, 0.000000, 598.335085], [26.075249, 29.235002, 0.969538, 21.681998]],
  ['3h', 'pi-fi16', 'gemini-carbon', 311221, [0.000000, 0.000000, 0.969385, 4.023818], [49.595818, 49.251213, 0.968610, 598.335085], [49.653752, 49.405939, 0.968721, 598.154817]],
  ['3h', 'pi-local', 'openai-gpt-6.3-astra', 525595, [0.000000, 0.000000, 0.964528, 1.382067], [-399.278040, -401.736163, 0.000000, 123.229389], [1.897053, 1.667058, 0.965313, 7.706358]],
  ['3h', 'pi-local', 'anthropic-sonnet-5.6', 525595, [0.000000, 0.000000, 0.944875, 1.382067], [-310.846308, -317.534914, 0.000000, 123.229389], [19.528873, 17.711386, 0.962901, 6.786470]],
  ['3h', 'pi-local', 'gemini-carbon', 525595, [0.000000, 0.000000, 0.953038, 1.382067], [49.853332, 49.942034, 0.952619, 123.229389], [49.921577, 49.955948, 0.952814, 123.182012]],
];

export const WIRE_BENCHMARK_ROWS: readonly WireBenchmarkRow[] = RAW.map(([scenario, slice, profileId, turns, liveDefault, batchDefault, wireGap]) => ({
  scenario, slice, sliceLabel: WIRE_SLICE_LABELS[slice], harness: WIRE_HARNESS_BY_SLICE[slice],
  profileId, turns, priorSource: PRIOR_BY_SLICE[slice].source, priorSha256: PRIOR_BY_SLICE[slice].sha256,
  liveDefault: cellOf(liveDefault), batchDefault: cellOf(batchDefault), wireGap: cellOf(wireGap),
}));

export const benchmarkRow = (scenario: WireScenarioId, slice: WireSliceId, profileId: string): WireBenchmarkRow => {
  const found = WIRE_BENCHMARK_ROWS.find((r) => r.scenario === scenario && r.slice === slice && r.profileId === profileId);
  if (!found) throw new Error(`missing wire benchmark row ${scenario}/${slice}/${profileId}`);
  return found;
};

/* Equal-weight mean across the four slices of savings (percent units). */
export const meanSavingsPct = (
  scenario: WireScenarioId, profileId: string, policy: WireBenchmarkPolicy, split: 'all' | 'test' = 'all',
): number => {
  const vals = WIRE_SLICE_ORDER.map((slice) => {
    const r = benchmarkRow(scenario, slice, profileId);
    const cell = policy === 'wire-gap' ? r.wireGap : r.batchDefault;
    return split === 'all' ? cell.savingsAllPct : cell.savingsTestPct;
  });
  return vals.reduce((a, b) => a + b, 0) / vals.length;
};

/* Measured kappa=0 sensitivity on the schema-v2 engine (OpenAI 3h, margin 0.02). */
export const KAPPA0_OPENAI_3H: readonly { slice: WireSliceId; savingsAllPct: number; savingsTestPct: number }[] = [
  { slice: 'cc-fi16', savingsAllPct: 10.424142, savingsTestPct: 4.576565 },
  { slice: 'codex-fi16', savingsAllPct: -0.563693, savingsTestPct: -0.396598 },
  { slice: 'pi-fi16', savingsAllPct: 2.048621, savingsTestPct: 1.295955 },
  { slice: 'pi-local', savingsAllPct: -0.772125, savingsTestPct: -1.266999 },
];

export const kappa0OpenAi3hMean = (split: 'all' | 'test' = 'all'): number => {
  const vals = KAPPA0_OPENAI_3H.map((r) => (split === 'all' ? r.savingsAllPct : r.savingsTestPct));
  return vals.reduce((a, b) => a + b, 0) / vals.length;
};

export type WireKappaSensitivity = {
  readonly kappa: number;
  readonly savingsAllPct: number;
  readonly savingsTestPct: number;
  readonly trainSavingsPct: number;
  readonly meanWallHours: number;
  readonly ccFi16SavingsAllPct: number;
};

/* Measured OpenAI 3h sensitivity at kappa = 0, 0.2 (shipped), 0.3 and 1.0 on the
   schema-v2 engine; train-only savings exclude held-out test-session cost. */
export const WIRE_KAPPA_SENSITIVITY_OPENAI_3H: readonly WireKappaSensitivity[] = [
  { kappa: 0, savingsAllPct: 2.784236, savingsTestPct: 1.052231, trainSavingsPct: 3.101318, meanWallHours: 16.582189, ccFi16SavingsAllPct: 10.424142 },
  { kappa: 0.2, savingsAllPct: 5.028760, savingsTestPct: 3.801053, trainSavingsPct: 5.238711, meanWallHours: 15.474017, ccFi16SavingsAllPct: 11.666377 },
  { kappa: 0.3, savingsAllPct: 1.843004, savingsTestPct: 1.794210, trainSavingsPct: 1.835478, meanWallHours: 12.775797, ccFi16SavingsAllPct: 1.406126 },
  { kappa: 1.0, savingsAllPct: 4.140380, savingsTestPct: 5.317266, trainSavingsPct: 3.869246, meanWallHours: 46.484135, ccFi16SavingsAllPct: 0.833702 },
];

export type WireWarmingVariantId = 'pi15-b600' | 'pi15-3h' | 'model-b600' | 'stream-b600';

export type WireWarmingSliceRow = {
  readonly slice: WireSliceId;
  readonly baseAllPct: number;
  readonly baseTestPct: number;
  readonly warmAllPct: number;
  readonly warmTestPct: number;
  readonly warmCount: number;
  readonly warmCostUsd: number;
};

export type WireWarmingVariant = {
  readonly id: WireWarmingVariantId;
  readonly label: string;
  readonly rows: readonly WireWarmingSliceRow[];
};

/* Opt-in wire-gap-warm LODO replays on Anthropic Sonnet 5.6 (schema v2 engine,
   fold priors, kappa 0.2, margin 0.02, pricing 2026-12-29); pure-$ wire-gap unwarmed
   baseline per slice from the same runs. */
export const WIRE_WARMING_LODO: readonly WireWarmingVariant[] = [
  {
    id: 'pi15-b600', label: "pi15 idle gate (p=0.15, 30m idle cap), 10m Batch queue",
    rows: [
      { slice: 'cc-fi16', baseAllPct: 33.522144, baseTestPct: 29.470517, warmAllPct: 33.520085, warmTestPct: 29.425832, warmCount: 842, warmCostUsd: 25.656052 },
      { slice: 'codex-fi16', baseAllPct: 22.993879, baseTestPct: 23.919317, warmAllPct: 23.096581, warmTestPct: 23.892914, warmCount: 290, warmCostUsd: 6.523171 },
      { slice: 'pi-fi16', baseAllPct: 27.018092, baseTestPct: 30.028838, warmAllPct: 28.962200, warmTestPct: 32.746553, warmCount: 4807, warmCostUsd: 189.146993 },
      { slice: 'pi-local', baseAllPct: 25.680528, baseTestPct: 24.256770, warmAllPct: 25.680528, warmTestPct: 24.256770, warmCount: 0, warmCostUsd: 0.000000 },
    ],
  },
  {
    id: 'pi15-3h', label: "pi15 idle gate, 3h Batch queue",
    rows: [
      { slice: 'cc-fi16', baseAllPct: 30.570614, baseTestPct: 26.505435, warmAllPct: 30.707384, warmTestPct: 26.553674, warmCount: 393, warmCostUsd: 12.979088 },
      { slice: 'codex-fi16', baseAllPct: 21.313174, baseTestPct: 22.678500, warmAllPct: 21.277859, warmTestPct: 22.610745, warmCount: 136, warmCostUsd: 2.987716 },
      { slice: 'pi-fi16', baseAllPct: 26.075249, baseTestPct: 29.235002, warmAllPct: 26.564658, warmTestPct: 30.453486, warmCount: 2041, warmCostUsd: 81.358278 },
      { slice: 'pi-local', baseAllPct: 19.528873, baseTestPct: 17.711386, warmAllPct: 19.528873, warmTestPct: 17.711386, warmCount: 0, warmCostUsd: 0.000000 },
    ],
  },
  {
    id: 'model-b600', label: "model continuation gate (p=1\u2212h), 10m Batch queue",
    rows: [
      { slice: 'cc-fi16', baseAllPct: 33.522144, baseTestPct: 29.470517, warmAllPct: 33.528338, warmTestPct: 29.469575, warmCount: 2878, warmCostUsd: 45.974244 },
      { slice: 'codex-fi16', baseAllPct: 22.993879, baseTestPct: 23.919317, warmAllPct: 22.971298, warmTestPct: 23.894504, warmCount: 2320, warmCostUsd: 25.796629 },
      { slice: 'pi-fi16', baseAllPct: 27.018092, baseTestPct: 30.028838, warmAllPct: 29.236413, warmTestPct: 33.164662, warmCount: 12302, warmCostUsd: 268.207945 },
      { slice: 'pi-local', baseAllPct: 25.680528, baseTestPct: 24.256770, warmAllPct: 25.679334, warmTestPct: 24.259718, warmCount: 118, warmCostUsd: 0.539733 },
    ],
  },
  {
    id: 'stream-b600', label: "streaming prior sensitivity (p=1, 60m cap), 10m Batch queue",
    rows: [
      { slice: 'cc-fi16', baseAllPct: 33.522144, baseTestPct: 29.470517, warmAllPct: 32.330603, warmTestPct: 28.034592, warmCount: 5491, warmCostUsd: 86.354319 },
      { slice: 'codex-fi16', baseAllPct: 22.993879, baseTestPct: 23.919317, warmAllPct: 22.212455, warmTestPct: 22.958827, warmCount: 3944, warmCostUsd: 43.421941 },
      { slice: 'pi-fi16', baseAllPct: 27.018092, baseTestPct: 30.028838, warmAllPct: 28.505200, warmTestPct: 32.241473, warmCount: 20033, warmCostUsd: 417.965681 },
      { slice: 'pi-local', baseAllPct: 25.680528, baseTestPct: 24.256770, warmAllPct: 25.535003, warmTestPct: 24.091634, warmCount: 4980, warmCostUsd: 40.272192 },
    ],
  },
];

export const warmingVariant = (id: WireWarmingVariantId): WireWarmingVariant => {
  const v = WIRE_WARMING_LODO.find((x) => x.id === id);
  if (!v) throw new Error(`missing warming variant ${id}`);
  return v;
};

export const meanWarmingPct = (id: WireWarmingVariantId, policy: 'base' | 'warm', split: 'all' | 'test'): number => {
  const rows = warmingVariant(id).rows;
  const vals = rows.map((r) => policy === 'base' ? (split === 'all' ? r.baseAllPct : r.baseTestPct) : (split === 'all' ? r.warmAllPct : r.warmTestPct));
  return vals.reduce((a, b) => a + b, 0) / vals.length;
};

export const totalWarmSpendUsd = (id: WireWarmingVariantId): number =>
  warmingVariant(id).rows.reduce((a, r) => a + r.warmCostUsd, 0);

export const totalWarmCount = (id: WireWarmingVariantId): number =>
  warmingVariant(id).rows.reduce((a, r) => a + r.warmCount, 0);
