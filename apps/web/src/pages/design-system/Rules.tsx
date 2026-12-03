import { Card, Table } from '@merlin/ui';
import { MODEL } from '../../docs/model';
import { DsBlock } from './DsBlock';

const AXIS_GROUPS = MODEL.axes.groups;
const AXIS_SPEC = MODEL.axes.config;
const THEME_AXES = MODEL.axes.runtime;
const THEME_LAYERS = MODEL.axes.layers;
const DESIGN_RULES = MODEL.rules;
const PRECEDENCE = MODEL.system.precedence;
const RUNTIME = MODEL.system.runtime;
const RAIL_ROWS = MODEL.system.rails;

const PACK_LABELS = MODEL.packs.map((pack) => pack.label).join(', ');
const KIT_LABELS = MODEL.iconKits.map((kit) => kit.label).join(', ');
const DEFAULT_PACK = MODEL.packs.find((pack) => pack.id === MODEL.defaultPack) ?? MODEL.packs[0];

const AXIS_COPY: Record<string, { label: string; values: string; owner: string }> = {
  theme: {
    label: 'Theme',
    values: 'light, dark',
    owner: 'Auto resolves before paint; ThemeToggle follows the system.',
  },
  brand: {
    label: 'Brand',
    values: `${PACK_LABELS}. Default: ${DEFAULT_PACK.label}.`,
    owner: 'Boot and store check the id against the pack registry.',
  },
  iconKit: {
    label: 'Icon kit',
    values: KIT_LABELS,
    owner: 'The gate CSS reveals one use element per kit.',
  },
};

/* A new runtime axis must arrive with copy. A fallback would hide the gap;
   a build error names it. */
for (const key of Object.keys(THEME_AXES)) {
  if (!AXIS_COPY[key]) throw new Error(`Rules: missing axis copy for "${key}"`);
}

const AXIS_ROWS = Object.entries(THEME_AXES).map(([key, attribute]) => {
  const copy = AXIS_COPY[key];
  return [
    copy.label,
    <code className="ds-inline-code">{attribute}</code>,
    <>
      <span className="ds-axis-values">{copy.values}</span>
      <span className="ds-axis-owner">{copy.owner}</span>
    </>,
  ];
});

const CONFIG_ROWS = AXIS_SPEC.map((axis) => [
  axis.label,
  <span className="ds-axis-values">{axis.values}</span>,
  <code className="ds-inline-code">{axis.path} · {axis.validator}</code>,
]);

const LADDER_ROWS = PRECEDENCE.map((row, index) => [
  <span className="ds-rank">{index + 1}</span>,
  row.level,
  <code className="ds-inline-code">{row.setBy}</code>,
  <code className="ds-inline-code">{row.example}</code>,
]);

/* Rule statements and bounds come from the engine. The page renders them, so
   the reference cannot disagree with the contract the tests read. */
const RULE_ROWS = Object.entries(DESIGN_RULES).map(([id, rule]) => [
  <code className="ds-inline-code">{id}</code>,
  rule.statement,
  rule.roles
    ? rule.roles.map(({ property, tokens }) => `${property} → ${tokens}`).join('; ')
    : rule.bound ?? '',
]);

export function Rules() {
  return (
    <div className="ds-story">
      <DsBlock id="axes" title="Axes">
        <p className="ds-note">
          Two layers. Root attributes switch a resolved face. Config axes hold
          the values a pack, a brand, or a lab control writes.
        </p>
        <Table
          label="Root attributes"
          size="sm"
          columns={['Axis', 'Attribute', 'Values and owner']}
          rows={AXIS_ROWS}
        />
        <p className="ds-note">
          {AXIS_SPEC.length} config axes in {AXIS_GROUPS.length} groups. Every one
          validates on the way in. An unknown key throws; an unsafe value drops.
        </p>
        <Table
          label="Config axes"
          size="sm"
          columns={['Axis', 'Values', 'Path and validator']}
          rows={CONFIG_ROWS}
        />
      </DsBlock>

      <DsBlock id="precedence" title="Precedence">
        <p className="ds-note">
          Two orders answer two questions. The merge order decides the value.
          The CSS layer order decides which authored rule wins.
        </p>
        <Table
          label="Override ladder"
          size="sm"
          columns={['#', 'Level', 'Set by', 'Example']}
          rows={LADDER_ROWS}
        />
        <ol className="ds-layers" aria-label="CSS layer order">
          {THEME_LAYERS.map((layer, index) => (
            <li className="ds-layer" key={layer}>
              {index > 0 ? <span className="ds-layer-arrow" aria-hidden="true">→</span> : null}
              {layer}
            </li>
          ))}
        </ol>
        <p className="ds-note">
          The order is declared once in axes.js. Specificity cannot reorder it.
          Pack and reader values are merged in JavaScript, then written into the
          generated sheet, so they own no CSS layer. The three authored layers are
          the seam for hand-authored overrides.
        </p>
      </DsBlock>

      <DsBlock id="design-rules" title="Design rules">
        <p className="ds-note">
          One module owns each statement and its bound. The generated contract
          carries the same object at <code className="ds-inline-code">rules</code>,
          so this table and the tests cannot drift.
        </p>
        <Table
          label="Design rules"
          size="sm"
          columns={['Rule', 'Statement', 'Bound']}
          rows={RULE_ROWS}
        />
      </DsBlock>

      <DsBlock id="runtime" title="Runtime">
        <p className="ds-note">Three moments. One brand writer.</p>
        <div className="ds-runtime">
          {RUNTIME.map((step) => (
            <Card className="ds-runtime-card" key={step.title}>
              <Card.Header title={step.title} titleAs="h4" titleSize="sm" />
              <p>{step.body}</p>
            </Card>
          ))}
        </div>
        <p className="ds-note">
          The lab and the home kit section share this store. They cannot drift.
        </p>
      </DsBlock>

      <DsBlock id="guards" title="Guards">
        <Table
          label="Safety rails"
          size="sm"
          columns={['Guard', 'What it stops']}
          rows={RAIL_ROWS}
        />
      </DsBlock>
    </div>
  );
}
