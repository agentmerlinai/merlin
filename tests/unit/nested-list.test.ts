import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTheme } from '../../packages/theme/tokens.ts';
import { resolvePackConfig } from '../../packages/theme/pack.ts';
import { getThemePack } from '../../packages/theme/packs/index.ts';

/* The nested-list geometry is one token chain: the component step aliases the
   space scale, so any pack that retunes sizing or density moves indentation
   without touching the component sheet. */
test('nested list: every pack resolves the indent step through the space scale', () => {
  const floor = computeTheme();
  for (const id of ['merlin', 'blueprint', 'material-3', 'paper']) {
    const theme = computeTheme(resolvePackConfig(getThemePack(id)).config);
    assert.equal(theme.componentSemantic['--nest-indent'], 'var(--space-3)', `${id}: indent alias`);
    assert.equal(theme.componentSemantic['--nest-row-pad-inline'], 'var(--space-2)', `${id}: row inset alias`);
    if (id === 'blueprint') {
      assert.notEqual(theme.primitives['--space-3'], floor.primitives['--space-3'], 'the pack moves the step');
    }
  }
});
