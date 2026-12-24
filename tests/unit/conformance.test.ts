/* The kit behavior contract is part of the public component API. This gate
   reads the generated manifest, not the source files, so a contract that the
   generator rejected can never reach a consumer. The vocabulary comes from
   the same schema the generator validates against. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CONTRACT_ROLES, CONTRACT_NAME_FROM, type KitManifest } from '../../packages/ui/contract.ts';

const ROOT = resolve(import.meta.dirname, '../..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

const manifest = JSON.parse(read('packages/ui/kit-manifest.json')) as KitManifest;
const components = manifest.components;

/* The keyboard contract is required where a key does real work. Static
   components may declare none. */
const INTERACTIVE = new Set(['Button', 'Input', 'Disclosure', 'Tabs']);

test('conformance: every component declares a valid behavior contract', () => {
  assert.ok(components.length > 0, 'the manifest has no components');

  for (const { name, contract } of components) {
    assert.ok(contract && typeof contract === 'object', `${name}: missing contract`);
    assert.ok(
      Array.isArray(contract.a11y?.roles) && contract.a11y.roles.length > 0,
      `${name}: a11y.roles must be a non-empty array`
    );
    assert.ok(Array.isArray(contract.a11y?.keyboard), `${name}: a11y.keyboard must be an array`);
    assert.ok(
      (CONTRACT_NAME_FROM as readonly string[]).includes(contract.a11y?.nameFrom ?? ''),
      `${name}: a11y.nameFrom "${contract.a11y?.nameFrom}" is not in the enum`
    );
    assert.ok(
      Array.isArray(contract.behavior) && contract.behavior.length > 0,
      `${name}: behavior must be a non-empty array`
    );

    for (const role of contract.a11y?.roles ?? []) {
      assert.ok(CONTRACT_ROLES.includes(role), `${name}: role "${role}" is outside the vocabulary`);
    }
    for (const statement of contract.behavior) {
      assert.ok(
        typeof statement === 'string' && statement.trim().length > 0,
        `${name}: behavior entries must be non-empty strings`
      );
    }
  }
});

test('conformance: interactive components declare their keyboard contract', () => {
  for (const { name, contract } of components) {
    if (!INTERACTIVE.has(name)) continue;
    assert.ok((contract.a11y?.keyboard ?? []).length > 0, `${name}: an interactive component must declare its keys`);
  }
});

/* Variant names are public surface. An undocumented variant is a name a
   consumer cannot interpret; a documented variant with no rule paints the root
   fill silently, so the sheet is checked too. */
test('conformance: every variant is documented and styled', () => {
  for (const { name, contract, variants, sheet } of components) {
    if (!variants?.variant || !contract.variants) continue;
    assert.ok(sheet !== null, `${name}: a variant requires a sheet`);
    assert.deepEqual(
      Object.keys(contract.variants).sort(),
      [...variants.variant].sort(),
      `${name}: contract.variants must name exactly the CVA variants`
    );
    for (const variant of variants.variant ?? []) {
      assert.match(read(sheet), new RegExp(`\\.${variant}\\s*\\{`), `${sheet}: .${variant} has no rule`);
    }
  }
});

/* The manifest feeds the agent contract. Both published copies must carry the
   identical contract, and the theme and public copies must stay byte-equal. */
test('conformance: published component contracts match the manifest', () => {
  const themePath = 'packages/theme/design-system/components.json';
  const publicPath = 'apps/web/public/design-system/components.json';
  assert.equal(read(publicPath), read(themePath), `${publicPath} is not byte-equal to ${themePath}`);

  const published = (JSON.parse(read(themePath)) as KitManifest).components;
  assert.deepEqual(
    published.map(({ name, contract }) => ({ name, contract })),
    components.map(({ name, contract }) => ({ name, contract }))
  );
});
