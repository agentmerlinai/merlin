/* The architecture page documents specs/provider-abstraction. This test feeds
   the page parser the same files and asserts the facts the page promises, so a
   spec change either updates the page or fails here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildArchitectureData } from '../../apps/web/src/data/architecture-source.mjs';
import { architectureData as load, architectureInputs as inputs } from '../support/architecture.mjs';

test('architecture data: roadmap and ledger agree', () => {
  const data = load();
  assert.equal(data.status, 'Design proposal, revision 2', 'the page badges the doc status');
  assert.equal(data.specCount, 44, 'the ledger lists every PR');
  assert.equal(data.codeTotal, 7670, 'the ledger code total is exact');
  assert.equal(data.testTotal, 6880, 'the ledger test total is exact');
  assert.equal(data.testShare, 47, 'the published test share is exact');
  assert.equal(data.locTotal, 14550, 'the ledger total is exact');
  assert.equal(data.averageLoc, 331, 'the published average is exact');
  assert.equal(data.milestones.length, 8, 'the roadmap has eight milestones');
  assert.deepEqual(data.milestones.map((milestone) => milestone.order), [1, 2, 3, 4, 5, 6, 7, 8]);
  const ids = data.milestones.flatMap((milestone) => milestone.specs.map((spec) => spec.id));
  assert.equal(new Set(ids).size, 44, 'each PR appears in exactly one milestone');
  for (const spec of data.milestones.flatMap((milestone) => milestone.specs)) {
    assert.equal(spec.loc, spec.code + spec.tests, `${spec.id}: code plus tests is the budget`);
  }
  for (const milestone of data.milestones) {
    assert.equal(
      milestone.code,
      milestone.specs.reduce((sum, spec) => sum + spec.code, 0),
      `milestone ${milestone.order}: code matches its PRs`
    );
    assert.equal(
      milestone.tests,
      milestone.specs.reduce((sum, spec) => sum + spec.tests, 0),
      `milestone ${milestone.order}: tests match its PRs`
    );
    assert.equal(
      milestone.loc,
      milestone.specs.reduce((sum, spec) => sum + spec.loc, 0),
      `milestone ${milestone.order}: LOC matches its PRs`
    );
  }
});

test('architecture data: every dependency and spec file resolves', () => {
  const data = load();
  const known = new Set(data.milestones.flatMap((milestone) => milestone.specs.map((spec) => spec.id)));
  for (const milestone of data.milestones) {
    for (const spec of milestone.specs) {
      assert.ok(spec.title.length > 0, `${spec.id}: title`);
      assert.ok(spec.goal.length > 0, `${spec.id}: goal`);
      assert.ok(spec.concern.length > 0, `${spec.id}: concern`);
      assert.ok(spec.path.startsWith('specs/provider-abstraction/'), `${spec.id}: spec path`);
      for (const need of spec.needs) assert.ok(known.has(need), `${spec.id}: unknown dependency ${need}`);
    }
  }
  const dataPlane = data.milestones.find((milestone) => milestone.order === 2);
  assert.equal(dataPlane.lanes.length, 2, 'the data plane and the edge run as two lanes');
  assert.deepEqual(dataPlane.lanes.map((lane) => lane.letter), ['B', 'C']);
});

/* Every PR answers the same three questions on the page: what it needs, what
   it adds, and what a later owner still closes. The last field comes from
   `Out of scope`, so the page never invents a second roadmap narrative. */
test('architecture data: every PR states its next step', () => {
  const data = load();
  const order = data.milestones.flatMap((milestone) => milestone.specs.map((spec) => spec.id));
  const rank = new Map(order.map((id, index) => [id, index]));
  for (const milestone of data.milestones) {
    for (const spec of milestone.specs) {
      assert.ok(spec.missing.length > 0, `${spec.id}: names what it leaves`);
      for (const owner of spec.next) {
        assert.ok(rank.has(owner), `${spec.id}: unknown owner ${owner}`);
        assert.ok(rank.get(owner) > rank.get(spec.id), `${spec.id}: owner ${owner} lands later`);
      }
    }
  }
  const byId = new Map(data.milestones.flatMap((milestone) => milestone.specs.map((spec) => [spec.id, spec])));
  assert.deepEqual(byId.get('A3').next, ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'D1'], 'the substrate owner list expands');
  assert.deepEqual(byId.get('D4').next, ['F3', 'G1', 'H1', 'H2', 'H3', 'H4'], 'a range expands');
  assert.deepEqual(byId.get('F2').next, ['F3'], 'an earlier prerequisite is not a next step');
  assert.deepEqual(byId.get('H3').next, ['H4'], 'an earlier cross-reference is not a next step');
  assert.deepEqual(byId.get('I3').next, [], 'the release gate closes the plan');

  const unlocks = data.milestones.map((milestone) => milestone.unlocks);
  assert.deepEqual(unlocks.slice(0, -1).map((entry) => entry.order), [2, 3, 4, 5, 6, 7, 8], 'each milestone hands the next one its gate');
  assert.deepEqual(unlocks[0].ids, ['A4', 'A7'], 'the substrate opens the data plane');
  assert.deepEqual(unlocks[2].ids, ['D4'], 'the kernel opens the kinds');
  assert.deepEqual(unlocks[6].ids, ['H8'], 'the adapters open guards and release');
  assert.equal(unlocks[7], null, 'the release gate hands nothing on');
});

/* Proof is a closed vocabulary because the reader scans it. A missing, unknown,
   duplicated, or reordered kind must fail the build, never reach the page. */
test('architecture data: every PR names a proof kind', () => {
  const data = load();
  const kinds = new Set();
  for (const milestone of data.milestones) {
    for (const spec of milestone.specs) {
      assert.ok(spec.proof.length >= 1 && spec.proof.length <= 2, `${spec.id}: one or two proof kinds`);
      for (const kind of spec.proof) kinds.add(kind);
    }
    const counts = milestone.specs.length;
    for (const entry of milestone.proof) {
      assert.ok(entry.count > 0, `milestone ${milestone.order}: ${entry.kind} has PRs`);
      assert.equal(
        entry.count,
        milestone.specs.filter((spec) => spec.proof.includes(entry.kind)).length,
        `milestone ${milestone.order}: ${entry.kind} count matches its PRs`
      );
    }
    assert.ok(milestone.proof.length <= counts, 'no milestone lists more kinds than PRs');
  }
  assert.deepEqual([...kinds].sort(), ['guard', 'property', 'protocol', 'unit'], 'the page never shows an unlisted kind');
});

test('architecture data: a broken Proof line fails the build', () => {
  const cases = [
    ['missing **Proof:** line', (text) => text.replace(/\*\*Proof:\*\*.*\n\n/, '')],
    ['unknown kind "smoke"', (text) => text.replace(/\*\*Proof:\*\*.*/, '**Proof:** smoke')],
    ['duplicate kind', (text) => text.replace(/\*\*Proof:\*\*.*/, '**Proof:** unit, unit')],
    ['out of canonical order', (text) => text.replace(/\*\*Proof:\*\*.*/, '**Proof:** protocol, unit')],
    ['name one or two kinds', (text) => text.replace(/\*\*Proof:\*\*.*/, '**Proof:** unit, protocol, guard')],
  ];
  const file = 'specs/provider-abstraction/b2-money-and-rates.md';
  for (const [message, mutate] of cases) {
    const broken = inputs();
    broken.specs[file] = mutate(broken.specs[file]);
    assert.throws(() => buildArchitectureData(broken), (error) => error.message.includes(message));
  }
});

/* A reviewer judges correctness from the checks, so every spec must carry
   them and the roadmap must not invent any. One sentence stays one check. */
test('architecture data: every PR states its checks verbatim', () => {
  const data = load();
  const specs = data.milestones.flatMap((milestone) => milestone.specs);
  for (const spec of specs) {
    assert.ok(spec.checks.length >= 1, `${spec.id}: states at least one check`);
    for (const check of spec.checks) {
      assert.ok(check.length > 0, `${spec.id}: empty check`);
      assert.doesNotMatch(check, /Proof:|Size note:/, `${spec.id}: check leaks spec metadata`);
      assert.match(check, /[.!?]$/, `${spec.id}: check ends as a sentence`);
    }
  }
  const byId = new Map(specs.map((spec) => [spec.id, spec]));
  assert.equal(byId.get('B2').checks.length, 5, 'B2 states five checks');
  assert.equal(byId.get('E2').checks.length, 2, 'E2 states the suite and the property');
  assert.equal(byId.get('D4').checks.length, 4, 'the size note is not a check');
  for (const milestone of data.milestones) {
    assert.equal(
      milestone.checks,
      milestone.specs.reduce((sum, spec) => sum + spec.checks.length, 0),
      `milestone ${milestone.order}: checks match its PRs`
    );
  }
});

test('architecture data: the proof mix shifts from unit to protocol and guards', () => {
  const data = load();
  const mix = Object.fromEntries(data.milestones.map((milestone) => [
    milestone.order,
    Object.fromEntries(milestone.proof.map(({ kind, count }) => [kind, count])),
  ]));
  assert.deepEqual(mix[1], { unit: 5, protocol: 1, guard: 1 }, 'the substrate is unit-led');
  assert.deepEqual(mix[5], { unit: 4 }, 'the response cache is unit-only');
  assert.deepEqual(mix[7], { protocol: 8, guard: 1 }, 'the adapters are protocol-led');
  assert.deepEqual(mix[8], { unit: 1, guard: 3 }, 'guards and release close the plan');
});

test('architecture data: the scope cells scan and never hedge', () => {
  const data = load();
  const scope = [...data.inScope, ...data.outOfScope];
  assert.ok(scope.every((cell) => cell.split(' ').length <= 5), 'a scope cell must fit one glance');
  assert.ok(scope.every((cell) => !/\bor\b/.test(cell)), 'a scope cell must name one thing, not an alternative');
});

test('architecture data: the design sections keep their shape', () => {
  const data = load();
  assert.equal(data.gaps.length, 5, 'five failure modes');
  assert.equal(data.principles.length, 9, 'nine design principles');
  assert.equal(data.inScope.length, 11, 'eleven in-scope duties');
  assert.equal(data.outOfScope.length, 11, 'eleven out-of-scope duties');
  assert.equal(data.layers.rows.length, 4, 'four layers');
  assert.equal(data.kinds.rows.length, 4, 'four model kinds');
  assert.equal(data.caches.rows.length, 3, 'three caches');
  assert.equal(data.runtimeFlow.length, 12, 'twelve pipeline steps');
  assert.equal(data.runtimeMatrix.rows.length, 6, 'six runtimes');
  assert.equal(data.prRules.length, 9, 'nine PR rules');
  assert.deepEqual(data.specTemplate, ['Goal', 'Contract added', 'Rules', 'Tests', 'Out of scope']);
  assert.equal(data.testing.length, 10, 'ten testing rules');
  assert.equal(data.success.length, 7, 'seven success criteria');
  assert.equal(data.rejected.rows.length, 24, 'twenty-four rejected alternatives');
  assert.equal(data.constraints.rows.length, 15, 'fifteen constraints');
  assert.equal(data.invariants.rows.length, 27, 'twenty-seven active guarantees');
});
