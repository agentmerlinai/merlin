import { Disclosure, Table } from '@merlin/ui';
import type { IconKit } from '@merlin/theme/kits';
import { MODEL } from '../../docs/model';
import { Icon } from '../../components/Icon';
import { DsBlock } from './DsBlock';
import { REFERENCE_THEME as theme } from './theme-contract';

/* Every semantic token, not a curated slice: a new role appears when the
   engine emits it. Samples for the story live in the model's system block. */
const SEMANTIC = Object.keys(theme.semanticLight);
const GUARANTEES = MODEL.system.guarantees;

const ICONS = MODEL.icons.canonical;
const KITS = MODEL.iconKits.map((kit) => [kit.id, kit] as const);
const RADIUS_STYLES = MODEL.radius.styles;
const RADIUS_KEYS = MODEL.radius.keys;
const SPACE_STEPS = theme.sizing.steps;

const SAMPLE = 'Build collaborative agent experiences.';

const TYPE_ROLE_ROWS = Object.entries(theme.scale.roles).map(([role, spec]) => [
  <code className="ds-token-name">--font-size-{role}</code>,
  <code>{spec.size}</code>,
  <code>{spec.leading}</code>,
  <code>{theme.primitives[`--font-tracking-${role}`]}</code>,
  <code>{spec.weight ?? 400}</code>,
]);

const WEIGHT_ROWS = Object.entries(theme.weights).map(([key, value]) => [
  <code className="ds-token-name">--weight-{key}</code>,
  <code>{value}</code>,
]);

const ICON_SIZE_ROWS = Object.entries(theme.componentSemantic)
  .filter(([token]) => token.startsWith('--icon-size-'))
  .map(([token, value]) => [token, value]);

/* A level is one shadow; a level that names a surface is tonal elevation and
   emits the paired `-surface` token. */
const ELEVATION_ROWS = Object.entries(theme.elevation.levels).flatMap(([level, spec]) => {
  const rows = [[`--elevation-${level}`, spec.shadow, spec.shadowDark ?? spec.shadow]];
  if (spec.surface !== undefined) {
    rows.push([`--elevation-${level}-surface`, spec.surface, spec.surfaceDark ?? spec.surface]);
  }
  return rows;
});

const STATE_ROWS = Object.entries(theme.states).map(([key, value]) => [
  <code className="ds-token-name">--state-{key}</code>,
  <code>{value}</code>,
]);

export function Foundations() {
  return (
    <div className="ds-foundations">
      <DsBlock id="tokens" title="Three layers, one direction">
        <p className="ds-note">
          A primitive is a raw value. A semantic role names the intent. A component
          token names a part. Components read roles and component tokens, never a
          primitive.
        </p>
        <ol className="ds-chain">
          <li><code>--color-primary-600</code><span>primitive</span></li>
          <li><code>--color-primary</code><span>semantic role</span></li>
          <li><code>--card-pad</code><span>component token</span></li>
        </ol>
      </DsBlock>

      <DsBlock id="colour" title="Colour roles">
        <p className="ds-note">Every role is computed from the brand hues. The same role has a light and a dark value. The action family copies the role the <code className="ds-inline-code">action</code> axis names, so a page reads one click fill.</p>
        <Disclosure label={`All ${SEMANTIC.length} semantic colour roles`} meta="light and dark">
        <Table
          surface="none"
          label="Semantic colour roles"
          size="sm"
          columns={['Token', 'Light', 'Dark']}
          rows={SEMANTIC.map((token) => [
            <code className="ds-token-name">{token}</code>,
            <span className="ds-token">
              <span className="ds-swatch-chip" aria-hidden="true" style={{ background: theme.semanticLight[token] }} />
              <code>{theme.semanticLight[token]}</code>
            </span>,
            <span className="ds-token">
              <span className="ds-swatch-chip" aria-hidden="true" style={{ background: theme.semanticDark[token] }} />
              <code>{theme.semanticDark[token]}</code>
            </span>,
          ])}
        />
        </Disclosure>
      </DsBlock>

      <DsBlock id="accessibility" title="Accessible by construction">
        <p className="ds-note">
          The guarantees are system properties. A component inherits them; a page
          does not re-argue them.
        </p>
        <div className="ds-facts">
          {GUARANTEES.map((item) => (
            <div className="ds-fact" key={item.title}>
              <strong>{item.title}</strong>
              <p>{item.body}</p>
            </div>
          ))}
        </div>
      </DsBlock>

      <DsBlock id="palettes" title="Palettes">
        <p className="ds-note">
          Each role owns a generated scale. The CTA pair sits outside the ramp
          and is solved for contrast. The <code className="ds-inline-code">chroma</code>{' '}
          axis sets each role&rsquo;s saturation: zero is an achromatic brand,
          not a list of hex overrides. The <code className="ds-inline-code">action</code>{' '}
          axis picks which role&rsquo;s pair the page reads.
        </p>
        <div className="ds-scales">
          {(['primary', 'accent', 'tertiary', 'neutral', 'error', 'warning', 'success'] as const).map((role) => (
            <div className="ds-scale" key={role}>
              <span className="ds-scale-name">{role}</span>
              <div className="ds-swatches" aria-hidden="true">
                {theme.palettes[role].filter((shade) => !shade.isCTA).map((shade) => (
                  <span key={shade.name} className="ds-swatch" style={{ background: shade.hex }} title={`${role}-${shade.name} ${shade.hex}`} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </DsBlock>

      <DsBlock id="type" title="Type roles, space, and corners">
        <p className="ds-note">
          One role per size. A role carries its own size, leading, tracking, and
          weight; a component asks for a role name, never a rung index. Each row
          is one role: it emits <code className="ds-inline-code">--font-size-</code>,
          {' '}<code className="ds-inline-code">--font-leading-</code>,{' '}
          <code className="ds-inline-code">--font-tracking-</code>, and{' '}
          <code className="ds-inline-code">--font-weight-</code> for that name.
          Omitted tracking derives from the heading family&rsquo;s category.
          A control and a field each pick their own corner rung through{' '}
          <code className="ds-inline-code">radius.control</code> and{' '}
          <code className="ds-inline-code">radius.field</code>.
        </p>
        <div className="ds-type">
          {Object.entries(theme.scale.roles).map(([role, spec]) => (
            <div className="ds-type-row" key={role}>
              <code>{role}</code>
              <span style={{ fontSize: spec.size, lineHeight: spec.leading, fontWeight: spec.weight ?? 400 }}>{SAMPLE}</span>
            </div>
          ))}
        </div>
        <Table
          label="Type roles"
          size="sm"
          columns={['Token', 'Size', 'Leading', 'Tracking', 'Weight']}
          rows={TYPE_ROLE_ROWS}
        />
        <Table
          label="Named weights"
          size="sm"
          columns={['Token', 'Value']}
          rows={WEIGHT_ROWS}
        />
        <div className="ds-space">
          {SPACE_STEPS.map((step) => (
            <div className="ds-space-row" key={step}>
              <code>{step * 4}px</code>
              <span className="ds-space-bar" style={{ width: `calc(var(--page-u) * ${step * 4})` }} />
            </div>
          ))}
        </div>
        <div className="ds-radii">
          {Object.entries(RADIUS_STYLES).map(([key, style]) => (
            <div className="ds-radius-row" key={key}>
              <code className="ds-radius-name">{style.label}</code>
              {RADIUS_KEYS.map((step) => (
                <div className="ds-radius" key={step}>
                  <span className="ds-radius-box" style={{ borderRadius: style.scale[step] }} />
                  <code>{step} · {style.scale[step]}</code>
                </div>
              ))}
            </div>
          ))}
        </div>
      </DsBlock>

      <DsBlock id="kits" title="Icon kits">
        <p className="ds-note">{ICONS.length} canonical glyph names, one drawing per kit. The studio swaps the kit without changing the markup.</p>
        <div className="ds-kits">
          {KITS.map(([key, kit]) => (
            <Disclosure key={key} label={kit.label} meta={`${ICONS.length} glyphs`}>
              <div className="ds-icons">
                {ICONS.map((name) => (
                  <span className="ds-icon" key={name}>
                    <Icon name={name} kit={key as IconKit} className="ds-kit-icon" />
                    <code>{name.replace('icon-', '')}</code>
                  </span>
                ))}
              </div>
            </Disclosure>
          ))}
        </div>
        <Table
          label="Icon size scale"
          size="sm"
          columns={['Token', 'Base value']}
          rows={ICON_SIZE_ROWS.map(([token, value]) => [
            <code className="ds-token-name">{token}</code>,
            <code>{value}</code>,
          ])}
        />
      </DsBlock>

      <DsBlock id="surfaces" title="Surfaces, elevation, and states">
        <div className="ds-surfaces">
          <div className="surface-panel ds-surface">panel</div>
          <div className="surface-well ds-surface">well</div>
          <div className="surface-plate ds-surface">plate</div>
        </div>
        <p className="ds-note">
          The surface ladder is ordered: <code className="ds-inline-code">--surface-1</code>{' '}
          is the page, <code className="ds-inline-code">--surface-5</code> the most
          subtle step. Depth is one elevation level, never a component-owned
          shadow. A level that names a surface is tonal elevation.
        </p>
        <Table
          label="Elevation ladder"
          size="sm"
          columns={['Token', 'Light', 'Dark']}
          rows={ELEVATION_ROWS.map(([token, light, dark]) => [
            <code className="ds-token-name">{token}</code>,
            <code>{light}</code>,
            <code>{dark}</code>,
          ])}
        />
        <p className="ds-note">
          One multiplier per interaction state. A component composites the state
          over its own container with <code className="ds-inline-code">color-mix</code>,
          so one value works on every surface and every hue.
        </p>
        <Table
          label="State layers"
          size="sm"
          columns={['Token', 'Multiplier']}
          rows={STATE_ROWS}
        />
        <div className="ds-motion">
          <span className="ds-motion-dot" aria-hidden="true" />
          <span>one hand curve · reduced motion removes the move</span>
        </div>
      </DsBlock>
    </div>
  );
}
