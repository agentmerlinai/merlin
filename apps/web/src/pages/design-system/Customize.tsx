import { Card, Table } from '@merlin/ui';
import { MODEL } from '../../docs/model';
import { siteHref } from '../../data/site';
import { DsBlock } from './DsBlock';
import { REFERENCE_THEME as theme } from './theme-contract';

/* One theme instance supplies every value this group shows. Nothing is typed
   by hand: the grid, the motion tokens, and the recipes all read the model. */

const AXIS_GROUPS = MODEL.axes.groups;
const AXIS_SPEC = MODEL.axes.config;
const EXTENSIONS = MODEL.system.seams;
const ROUTES = MODEL.system.writers;
const PRECEDENCE = MODEL.system.precedence;

const LAYOUT_ROWS = Object.entries(theme.layoutSemantic).map(([token, value]) => [
  <code className="ds-token-name">{token}</code>,
  <code>{value}</code>,
]);

const RESPONSIVE_ROWS = Object.entries(theme.layout.responsive).map(([breakpoint, rung]) => [
  <code className="ds-token-name">@media (min-width: {theme.layout.breakpoints[breakpoint]})</code>,
  <code>{rung.columns !== undefined ? `--grid-columns: ${rung.columns}` : '—'}</code>,
  <code>{rung.gutter ?? '—'}</code>,
]);

const MOTION_ROWS = [
  ...Object.entries(theme.motion.durations).map(([key, value]) => [`--motion-${key}`, value]),
  ...Object.entries(theme.motion.easing).map(([key, value]) => [`--ease-${key}`, value]),
].map(([token, value]) => [
  <code className="ds-token-name">{token}</code>,
  <code>{value}</code>,
]);

const TOKEN_SEAMS = EXTENSIONS.filter((row) => row.scope === 'token');

const SEAM_ROWS = TOKEN_SEAMS.map((row) => [
  row.need,
  <code className="ds-inline-code">{row.seam}</code>,
  row.guard,
]);

/* One config block per axis family. Each member is the example the axis spec
   already publishes, so the sample cannot name a key the engine rejects. */
const recipeBody = (example: string) => example.trim().replace(/^\{\s*/, '').replace(/\s*\}$/, '');

const RECIPES = AXIS_GROUPS.map((group) => {
  const axes = AXIS_SPEC.filter((axis) => axis.group === group);
  const body = axes.map((axis) => `  ${recipeBody(axis.example)}`).join(',\n');
  return { group, keys: axes.map((axis) => axis.key), sample: `{\n${body}\n}` };
});

const COLUMNS = theme.layout.columns;

export function Customize() {
  return (
    <div className="ds-story">
      <DsBlock id="customize" title="Move an axis at runtime">
        <p className="ds-note">
          One axis, three writers. Pick the writer that matches how long the
          change must last.
        </p>
        <Table
          label="Runtime writers"
          size="sm"
          columns={['Route', 'Writes', 'Covers']}
          rows={ROUTES.map((row) => [
            row.route,
            <code className="ds-inline-code">{row.writes}</code>,
            <span className="ds-axis-values">{row.scope}</span>,
          ])}
        />
        <p className="ds-note">
          All three reach <code className="ds-inline-code">applyTheme()</code>.
          One writer sets the attributes, regenerates the sheet, and persists
          the brand.
        </p>
      </DsBlock>

      <DsBlock id="overrides" title="The override ladder">
        <p className="ds-note">
          Use the smallest layer that answers the need. Each rung carries more
          validation than the one above it.
        </p>
        <ol className="ds-ladder ds-ladder--full" aria-label="Override ladder">
          {PRECEDENCE.map((step, index) => (
            <li key={step.level}>
              <span className="ds-ladder-n" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <strong>{step.level}</strong>
              <code>{step.example}</code>
              <p>{step.why}</p>
            </li>
          ))}
        </ol>
      </DsBlock>

      <DsBlock id="recipes" title="Recipes">
        <p className="ds-note">
          One config block per axis family. Pass it to a pack, or import it as
          brand JSON.
        </p>
        <div className="ds-recipes">
          {RECIPES.map((recipe) => (
            <div className="ds-recipe" key={recipe.group}>
              <h4>{recipe.group}</h4>
              <pre className="ds-config" tabIndex={0}><code>{recipe.sample}</code></pre>
            </div>
          ))}
        </div>
      </DsBlock>

      <DsBlock id="grid" title="Grid">
        <p className="ds-note">
          <code className="ds-inline-code">layout.js</code> emits one utility: a
          container, a column track, and one span class per column. A child that
          names no span takes one column. Below the stack rung every child takes
          the row. A rung in <code className="ds-inline-code">layout.responsive</code>{' '}
          redefines <code className="ds-inline-code">--grid-columns</code> or{' '}
          <code className="ds-inline-code">--layout-gutter</code> from a named
          breakpoint up, so a pack can step 4 → 8 → 12 columns.
        </p>
        <div className="ds-grid-demo grid" aria-hidden="true">
          {Array.from({ length: COLUMNS }, (_, index) => (
            <span className="ds-grid-cell" key={index}>{index + 1}</span>
          ))}
        </div>
        <div className="ds-grid-demo grid" aria-hidden="true">
          <span className="ds-grid-cell grid-span-4">span 4</span>
          <span className="ds-grid-cell grid-span-4">span 4</span>
          <span className="ds-grid-cell grid-span-4">span 4</span>
          <span className="ds-grid-cell grid-span-6">span 6</span>
          <span className="ds-grid-cell grid-span-6">span 6</span>
        </div>
        <Table
          label="Resolved layout tokens"
          size="sm"
          columns={['Token', 'Value']}
          rows={LAYOUT_ROWS}
        />
        {RESPONSIVE_ROWS.length > 0 ? (
          <Table
            label="Responsive rungs"
            size="sm"
            columns={['Query', 'Columns', 'Gutter']}
            rows={RESPONSIVE_ROWS}
          />
        ) : null}
      </DsBlock>

      <DsBlock id="motion" title="Motion">
        <p className="ds-note">
          Four durations and three curves. A component reads the token; a
          page never names a time. Hover or focus the track to run the base
          duration on the standard curve.
        </p>
        <div className="ds-motion-track" tabIndex={0} role="group" aria-label="Motion sample">
          <span className="ds-motion-bar" aria-hidden="true" />
        </div>
        <Table
          label="Motion tokens"
          size="sm"
          columns={['Token', 'Value']}
          rows={MOTION_ROWS}
        />
      </DsBlock>

      <DsBlock id="component-seams" title="Component seams">
        <p className="ds-note">
          A component token is a declared custom property. One class or one
          style attribute retunes it for a whole region; the recipe stays
          untouched.
        </p>
        <div className="ds-row ds-row--cards">
          <Card className="ds-card-demo">
            <Card.Header title="Default pad" titleAs="h4" titleSize="sm" />
            <p>The root reads <code className="ds-inline-code">--card-pad</code>; the theme declares its default.</p>
          </Card>
          <Card className="ds-card-demo ds-seam-card">
            <Card.Header title="Tuned pad" titleAs="h4" titleSize="sm" />
            <p>This card inherits one declaration from its class. Nothing else moves.</p>
          </Card>
        </div>
        <Table
          label="Token seams"
          size="sm"
          columns={['Need', 'Seam', 'Guard']}
          rows={SEAM_ROWS}
        />
        <p className="ds-note">
          The full seam ladder lives under <a href={`${siteHref('/design-system/reference/seams/')}#extension-points`}>extension points</a>.
        </p>
      </DsBlock>
    </div>
  );
}
