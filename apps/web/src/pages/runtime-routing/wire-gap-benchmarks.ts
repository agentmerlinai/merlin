/* Verified zero-shot LODO replay results for wire-gap vs fixed baselines.
   Single source of truth: summary.json of final-k02-{b600,3h}-{slice} runs
   (pricing 2026-12-29, uncapped pure-$ policy, margin 0.02, kappa 0.2) and
   legacy kappa=0 reference fix3h2-3h-*. Per-cell tuples are [allPct, testPct,
   tokenHitRate, meanSessionWallHours] rounded to 6 decimals; all means and
   ranges are reduced from rows here, never re-typed by hand. */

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
  'cc-fi16': { source: 'pi-only.json (trained on local Pi only)', sha256: '87c34f7a6eb6e8af7b674d5cf5a4c60ee61aad811d199613b352c1855528706a' },
  'codex-fi16': { source: 'pi-only.json (trained on local Pi only)', sha256: '87c34f7a6eb6e8af7b674d5cf5a4c60ee61aad811d199613b352c1855528706a' },
  'pi-fi16': { source: 'pi-only.json (trained on local Pi only)', sha256: '87c34f7a6eb6e8af7b674d5cf5a4c60ee61aad811d199613b352c1855528706a' },
  'pi-local': { source: 'fi16-only.json (trained on FI16 only)', sha256: 'ad3d44ca09dd7da424909a740820fd78ed343a717130e037d09364d3eb8c235b' },
};

const RAW: readonly RawRow[] = [
  ['b600', 'cc-fi16', 'openai-gpt-6.3-astra', 64026, [0, 0, 0.932631, 1.460927], [49.860225, 49.189212, 0.932557, 12.142609], [51.251077, 49.912581, 0.936631, 12.137938]],
  ['b600', 'cc-fi16', 'anthropic-sonnet-5.6', 64026, [0, 0, 0.918505, 1.460927], [-285.890553, -368.478481, 0, 12.142609], [33.463554, 29.369051, 0.921465, 4.098565]],
  ['b600', 'cc-fi16', 'gemini-carbon', 64026, [0, 0, 0.92371, 1.460927], [49.99455, 49.994502, 0.923694, 12.142609], [49.99455, 49.994502, 0.923694, 12.142609]],
  ['b600', 'codex-fi16', 'openai-gpt-6.3-astra', 64093, [0, 0, 0.956146, 1.803665], [47.592872, 47.836451, 0.95086, 15.803884], [51.34067, 51.72806, 0.959932, 15.803884]],
  ['b600', 'codex-fi16', 'anthropic-sonnet-5.6', 64093, [0, 0, 0.944189, 1.803665], [-347.119402, -316.107821, 0, 15.803884], [22.931664, 24.055299, 0.94506, 3.765657]],
  ['b600', 'codex-fi16', 'gemini-carbon', 64093, [0, 0, 0.941718, 1.803665], [50, 50, 0.941718, 15.803884], [50, 50, 0.941718, 15.803884]],
  ['b600', 'pi-fi16', 'openai-gpt-6.3-astra', 311221, [0, 0, 0.975384, 4.023818], [47.895562, 46.883428, 0.972252, 37.041111], [52.015529, 52.180978, 0.978594, 37.033897]],
  ['b600', 'pi-fi16', 'anthropic-sonnet-5.6', 311221, [0, 0, 0.958226, 4.023818], [-462.704953, -417.226448, 0, 37.041111], [26.956315, 30.003315, 0.961826, 8.399693]],
  ['b600', 'pi-fi16', 'gemini-carbon', 311221, [0, 0, 0.969385, 4.023818], [49.986251, 49.993494, 0.969358, 37.041111], [49.986251, 49.993494, 0.969358, 37.041111]],
  ['b600', 'pi-local', 'openai-gpt-6.3-astra', 525595, [0, 0, 0.964528, 1.382067], [46.466821, 48.069169, 0.957687, 8.056861], [50.537858, 50.498233, 0.967184, 8.056861]],
  ['b600', 'pi-local', 'anthropic-sonnet-5.6', 525595, [0, 0, 0.944875, 1.382067], [-310.846308, -317.534914, 0, 8.056861], [23.388605, 22.476695, 0.947317, 3.36706]],
  ['b600', 'pi-local', 'gemini-carbon', 525595, [0, 0, 0.953038, 1.382067], [49.998944, 50, 0.953035, 8.056861], [49.999885, 50, 0.953038, 8.056846]],
  ['3h', 'cc-fi16', 'openai-gpt-6.3-astra', 64026, [0, 0, 0.932631, 1.460927], [-353.772404, -501.402201, 0, 193.731198], [11.44964, 4.390493, 0.926924, 13.359826]],
  ['3h', 'cc-fi16', 'anthropic-sonnet-5.6', 64026, [0, 0, 0.918505, 1.460927], [-285.890553, -368.478481, 0, 193.731198], [29.666236, 25.922372, 0.925911, 16.710177]],
  ['3h', 'cc-fi16', 'gemini-carbon', 64026, [0, 0, 0.92371, 1.460927], [50.542805, 49.827924, 0.925295, 193.731198], [50.553992, 49.866959, 0.925328, 193.710527]],
  ['3h', 'codex-fi16', 'openai-gpt-6.3-astra', 64093, [0, 0, 0.956146, 1.803665], [-394.557772, -353.026707, 0, 253.807597], [4.052265, 5.765808, 0.945971, 12.541542]],
  ['3h', 'codex-fi16', 'anthropic-sonnet-5.6', 64093, [0, 0, 0.944189, 1.803665], [-347.119402, -316.107821, 0, 253.807597], [20.502231, 21.736056, 0.949149, 12.242722]],
  ['3h', 'codex-fi16', 'gemini-carbon', 64093, [0, 0, 0.941718, 1.803665], [49.423012, 49.341644, 0.940126, 253.807597], [49.557458, 49.405696, 0.940497, 253.622014]],
  ['3h', 'pi-fi16', 'openai-gpt-6.3-astra', 311221, [0, 0, 0.975384, 4.023818], [-619.609151, -590.78006, 0, 598.335085], [0.186164, -0.856809, 0.963532, 32.361819]],
  ['3h', 'pi-fi16', 'anthropic-sonnet-5.6', 311221, [0, 0, 0.958226, 4.023818], [-462.704953, -417.226448, 0, 598.335085], [24.397305, 28.457351, 0.967899, 22.363729]],
  ['3h', 'pi-fi16', 'gemini-carbon', 311221, [0, 0, 0.969385, 4.023818], [49.595818, 49.251213, 0.968609, 598.335085], [49.653752, 49.405939, 0.968721, 598.154817]],
  ['3h', 'pi-local', 'openai-gpt-6.3-astra', 525595, [0, 0, 0.964528, 1.382067], [-399.27804, -401.736163, 0, 123.229389], [-8.37649, -8.801421, 0.94001, 11.127222]],
  ['3h', 'pi-local', 'anthropic-sonnet-5.6', 525595, [0, 0, 0.944875, 1.382067], [-310.846308, -317.534914, 0, 123.229389], [18.261591, 16.615888, 0.960635, 6.969633]],
  ['3h', 'pi-local', 'gemini-carbon', 525595, [0, 0, 0.953038, 1.382067], [49.853332, 49.942034, 0.952619, 123.229389], [49.921577, 49.955948, 0.952814, 123.182012]],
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

/* Equal-weight mean across the four slices of savings (percent units, e.g. 51.29 = +51.29%). */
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

/* Legacy kappa=0 reference on OpenAI 3h (fix3h2-3h-* summary.json, pre-hysteresis runs). */
export const LEGACY_KAPPA0_OPENAI_3H: readonly { slice: WireSliceId; savingsAllPct: number; savingsTestPct: number }[] = [
  { slice: 'cc-fi16', savingsAllPct: 10.412698, savingsTestPct: 1.160957 },
  { slice: 'codex-fi16', savingsAllPct: -0.124299, savingsTestPct: 0.929161 },
  { slice: 'pi-fi16', savingsAllPct: -2.54537, savingsTestPct: -3.270008 },
  { slice: 'pi-local', savingsAllPct: -10.132047, savingsTestPct: -11.317589 },
];

export const legacyKappa0OpenAi3hMean = (split: 'all' | 'test' = 'all'): number => {
  const vals = LEGACY_KAPPA0_OPENAI_3H.map((r) => (split === 'all' ? r.savingsAllPct : r.savingsTestPct));
  return vals.reduce((a, b) => a + b, 0) / vals.length;
};
