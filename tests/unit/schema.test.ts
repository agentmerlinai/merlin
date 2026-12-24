/* The schema is the published input contract. It must accept every shipped
   pack and every published axis example, and it must reject a key the runtime
   rejects. Comparing the generated file to its writer is not enough: that only
   proves the file is current, not that it describes the engine. */
import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import { themeSchema } from '../../packages/theme/schema.ts';
import { AXIS_SPEC } from '../../packages/theme/axis-spec.ts';
import { DEFAULT_AXIS_INPUT } from '../../packages/theme/defaults.ts';
import { THEME_PACKS } from '../../packages/theme/packs/index.ts';

const ajv = new Ajv({ allErrors: true, strict: false });
const validate = ajv.compile(themeSchema());
const text = () => ajv.errorsText(validate.errors, { separator: '; ' });
const accept = (data: unknown, label: string): void => assert.ok(validate(data), `${label}: ${text()}`);

test('schema: the default input and every pack validate', () => {
  accept(DEFAULT_AXIS_INPUT, 'default axis input');
  for (const [id, pack] of Object.entries(THEME_PACKS)) {
    accept(pack.config, `pack ${id}`);
  }
});

test('schema: every published axis example validates', () => {
  for (const axis of AXIS_SPEC) {
    accept(JSON.parse(axis.example), `axis ${axis.key} example`);
  }
});

test('schema: an empty config is valid and an unknown axis is not', () => {
  accept({}, 'empty config');
  assert.equal(validate({ colour: 'red' }), false, 'an unknown root key must fail');
});

test('schema: nested blocks reject keys the resolvers reject', () => {
  assert.equal(validate({ families: { preset: 'plex', nope: true } }), false);
  assert.equal(validate({ motion: { instant: [] } }), false);
  assert.equal(validate({ sizing: { step: 4 } }), false);
  assert.equal(validate({ layout: { columns: 0 } }), false);
  assert.equal(validate({ elevation: { levels: { 1: { shadow: '0 1px', nope: 1 } } } }), false);
});

/* The reset marker is part of the contract, not an implementation detail: a
   layer may clear a whole axis or one leaf inside it, and the published schema
   must say what the resolvers accept. A typo inside a cleared block is still a
   typo — the key lists stay closed. */
test('schema: the reset marker validates wherever a resolver takes it', () => {
  for (const axis of AXIS_SPEC) accept({ [axis.key]: null }, `${axis.key} cleared`);
  accept({
    chroma: { accent: null },
    palette: { primary: { 500: null } },
    scale: { roles: { display: { size: null, leading: null, fluid: null } } },
    layout: { breakpoints: { md: null }, responsive: { lg: { columns: null } } },
    measure: { prose: null },
    elevation: { levels: { 1: { shadowDark: null } } },
    semantic: { light: { '--surface-1': null } },
    components: { '--control-pad-md': null },
    motion: { durations: { fast: null } },
    families: { preset: null, overrides: { body: null } },
  }, 'nested resets');
  assert.equal(validate({ chroma: { acident: null } }), false, 'a cleared key is still a known key');
  assert.equal(validate({ states: { drag: null } }), false);
  assert.equal(validate({ pack: null }), false, 'the pack id is never cleared');
});
