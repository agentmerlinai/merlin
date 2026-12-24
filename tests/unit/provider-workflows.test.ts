/* The workflow provider treats an external source tree as a service repo:
   facts, source refs, and authored pages come from files, and missing source
   fails loudly. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildWorkflowBundle } from '../../packages/provider-workflows/extract.ts';

function write(path: string, body: string): void {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, body);
}

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'workflows-provider-'));
  write(join(root, 'workflows/precommit-review.js'), 'return defineWorkflow((workflow) => { const MAX_ROUNDS = 6; return MAX_ROUNDS; });\n');
  write(join(root, 'workflows/pr-review-ensemble.js'), 'return defineWorkflow((workflow) => { const MAX_DIFF_LINES = 40000; return MAX_DIFF_LINES; });\n');
  write(join(root, 'workflows/docs/precommit-review.json'), JSON.stringify({ id: 'precommit-review', page: { title: 'Precommit' }, steps: [{ id: 'one', title: 'One', body: ['body'] }], diagram: { id: 'precommit-round' } }));
  write(join(root, 'workflows/docs/pr-review-ensemble.json'), JSON.stringify({ id: 'pr-review-ensemble', page: { title: 'PR' }, steps: [{ id: 'two', title: 'Two', body: ['body'] }], diagram: { id: 'review-pipeline' } }));
  write(join(root, 'workflows/docs/review-gates.json'), JSON.stringify({ angles: [{ id: 'architecture', file: 'prompts/_shared/gates-architecture.md', title: 'Architecture and reuse', icon: 'cube', body: 'Check boundaries.' }], core: [], scope: [] }));
  write(join(root, 'prompts/_shared/gates-architecture.md'), '# Architecture and reuse gate\n\nCheck boundaries.\n');
  write(join(root, 'prompts/_shared/review-spec.json'), JSON.stringify({ gateThresholds: { smallLines: 1000 } }));
  write(join(root, 'prompts/_shared/review-core.md'), '# Review core\n\nShared method.\n');
  write(join(root, 'prompts/_shared/review-scope.md'), '# Review scope\n\nShared contract.\n');
  return root;
}

interface WorkflowBundleFacts {
  constants: { precommit: Record<string, number>; prReview: Record<string, number> };
  precommit: { steps: Array<{ id: string }> };
  reviewGates: { angles: Array<{ id: string }> };
  shared: { reviewSpec: { gateThresholds: Record<string, number> } };
}

test('workflow provider: extracts constants, authored docs, and source refs from an external root', () => {
  const root = fixture();
  try {
    const bundle = buildWorkflowBundle({ root });
    const facts = bundle.facts['workflows'] as unknown as WorkflowBundleFacts;
    assert.equal(facts['constants']['precommit']['MAX_ROUNDS'], 6);
    assert.equal(facts['constants']['prReview']['MAX_DIFF_LINES'], 40000);
    assert.equal(facts['precommit']['steps'][0]['id'], 'one');
    assert.equal(facts['reviewGates']['angles'][0]['id'], 'architecture');
    assert.equal(facts['shared']['reviewSpec']['gateThresholds']['smallLines'], 1000);
    const refs = bundle.sourceRefs ?? [];
    assert.ok(refs.some((ref) => ref.fact === 'constants.precommit.MAX_ROUNDS' && ref.symbol === 'MAX_ROUNDS'));
    assert.ok(refs.some((ref) => ref.path === 'workflows/docs/precommit-review.json'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('workflow provider: a gate file without documented copy fails', () => {
  const root = fixture();
  try {
    write(join(root, 'prompts/_shared/gates-extra.md'), '# Extra gate\n\nUndocumented.\n');
    assert.throws(() => buildWorkflowBundle({ root }), /documented angle/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
