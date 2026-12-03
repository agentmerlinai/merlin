/* The runtime gate observes the real render. It proves both directions:
   every modeled component, part, and variant appears, and nothing rendered is
   absent from the model. The snapshot is an artifact, never the source. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runProbe } from '../../scripts/probe.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const MODEL_FILE = join(ROOT, 'packages/docs-model/model.json');
const SNAPSHOT = join(ROOT, 'packages/docs-model/observed.json');
const model = JSON.parse(readFileSync(MODEL_FILE, 'utf8'));

test('observe: a fresh probe covers the model in both directions', async () => {
  const { report, pageErrors, violations } = await runProbe({ root: ROOT, port: 5200 });
  assert.deepEqual(pageErrors, [], 'the probe threw during render');
  assert.ok(report?.components, 'the probe returned no observation');

  const impactful = violations.filter((violation) => violation.impact === 'serious' || violation.impact === 'critical');
  assert.deepEqual(impactful, [], 'the rendered components have an accessible-name or structure defect');

  const problems = [];
  for (const component of model.components) {
    const observed = report.components[component.name];
    if (!observed) {
      problems.push(`${component.name}: not observed`);
      continue;
    }
    for (const [group, values] of Object.entries(component.variants)) {
      for (const value of values) {
        if (!observed.variants.includes(`${group}=${value}`)) problems.push(`${component.name}: ${group}=${value} did not render`);
      }
    }
    for (const part of component.parts) {
      if (!observed.parts.includes(part.name)) problems.push(`${component.name}: part ${part.name} did not render`);
    }
    for (const error of observed.errors) problems.push(`${component.name}: ${error}`);
    const allowed = new Set([...component.contract.a11y.roles, 'generic']);
    for (const role of observed.roles) {
      if (!allowed.has(role)) problems.push(`${component.name}: rendered role "${role}" is not in the contract`);
    }
  }

  for (const [name, observed] of Object.entries(report.components)) {
    const component = model.components.find((entry) => entry.name === name);
    if (!component) {
      problems.push(`${name}: observed but not modeled`);
      continue;
    }
    for (const label of observed.variants) {
      if (label === 'default' || label === 'specimen') continue;
      const [group, value] = label.split('=');
      if (!component.variants[group]?.includes(value)) problems.push(`${name}: unmodeled variant "${label}"`);
    }
    for (const part of observed.parts) {
      if (!component.parts.some((entry) => entry.name === part)) problems.push(`${name}: unmodeled part "${part}"`);
    }
  }

  assert.deepEqual(problems, []);
});

test('observe: the committed snapshot matches the current model', () => {
  assert.ok(existsSync(SNAPSHOT), 'run `npm run observe` after changing the surface');
  const snapshot = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
  const hash = createHash('sha256').update(readFileSync(MODEL_FILE)).digest('hex');
  assert.equal(snapshot.staticHash, hash, 'observed.json is stale: run `npm run observe`');
});
