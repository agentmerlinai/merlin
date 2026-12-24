/* eslint-disable @typescript-eslint/no-deprecated -- `link` is a catalog run key; the rule mistakes it for String.prototype.link. */
import type { SurfaceComponentProps, SurfaceElement } from '@merlin/surface/catalog';
import { defineNestedSurface, type NestedElement } from '@merlin/surface/source';
import { tokenClass } from '@merlin/theme/roles';
import { MERLIN } from '../../docs/model.ts';
import { REFERENCE_DOMAINS } from '../design-system/reference-meta.ts';
import { inlineRuns, paragraph } from '../../surfaces/inline.ts';

/* The six reference bodies. Every table is computed from the model the build
   reads; the surface only names the section and the order. The section ids and
   titles come from the authored reference meta, so the rail and the body cannot
   drift. */

const THEME = MERLIN.theme;
type Entry = readonly [string, SurfaceElement];

const table = (id: string, props: SurfaceComponentProps['Table']): Entry => [
  id,
  { type: 'Table', props, children: [] },
];

const prose = (id: string, blocks: SurfaceComponentProps['Prose']['blocks']): Entry => [
  id,
  { type: 'Prose', props: { blocks }, children: [] },
];

const specimen = (id: string, specimenId: string): Entry => [
  id,
  { type: 'Specimen', props: { id: specimenId }, children: [] },
];

const disclosure = (id: string, label: string, meta: string, child: string): Entry => [
  id,
  { type: 'Disclosure', props: { label, meta }, children: [child] },
];

const numbered = (id: string, label: string, items: readonly string[]): Entry => [
  id,
  { type: 'NumberedList', props: { label, items: [...items] }, children: [] },
];

const features = (id: string, label: string, items: { title: string; body: string }[], columns: 2 | 3 | 4): Entry => [
  id,
  { type: 'FeatureGroup', props: { label, items, columns }, children: [] },
];

const code = (value: string) => ({ code: value });

/* ---------- Values ---------- */

const SEMANTIC = Object.keys(THEME.semanticLight);
const GUARANTEES = MERLIN.system.guarantees;
const TYPE_STYLE_ROWS: SurfaceComponentProps['Table']['rows'] = Object.entries(MERLIN.fonts.styles).map(([style, spec]) => [
  code(`--text-${style}`),
  code(spec.scale),
  spec.voice,
  code(`${spec.size}/${spec.leading}`),
  spec.when,
]);
const TYPE_ROLE_ROWS: SurfaceComponentProps['Table']['rows'] = Object.entries(THEME.scale.roles).map(([role, spec]) => [
  code(`--font-size-${role}`),
  code(spec.size),
  code(spec.leading),
  code(THEME.primitives[`--font-tracking-${role}`] ?? ''),
  code(String(spec.weight ?? 400)),
]);
const WEIGHT_ROWS: SurfaceComponentProps['Table']['rows'] = Object.entries(THEME.weights).map(([key, value]) => [
  code(`--weight-${key}`),
  code(String(value)),
]);
const ICON_SIZE_ROWS: SurfaceComponentProps['Table']['rows'] = Object.entries(THEME.componentSemantic)
  .filter(([token]) => token.startsWith('--icon-size-'))
  .map(([token, value]) => [code(token), code(value)]);
const ELEVATION_ROWS: SurfaceComponentProps['Table']['rows'] = Object.entries(THEME.elevation.levels).flatMap(([level, spec]) => {
  const rows: SurfaceComponentProps['Table']['rows'][number][] = [
    [code(`--elevation-${level}`), code(spec.shadow), code(spec.shadowDark ?? spec.shadow)],
  ];
  /* The cast is read from the emitted semantic set, not the ladder: a pack may
     move a rung through `semantic`, and the table must show what the sheet
     paints. */
  const castKey = `--elevation-${level}-cast`;
  const cast = Object.hasOwn(THEME.semanticLight, castKey) ? THEME.semanticLight[castKey] : undefined;
  if (cast !== undefined) {
    rows.push([code(castKey), code(cast), code(THEME.semanticDark[castKey] ?? cast)]);
  }
  if (spec.surface !== undefined) {
    rows.push([code(`--elevation-${level}-surface`), code(spec.surface), code(spec.surfaceDark ?? spec.surface)]);
  }
  return rows;
});
const STATE_ROWS: SurfaceComponentProps['Table']['rows'] = Object.entries(THEME.states).map(([key, value]) => [
  code(`--state-${key}`),
  code(String(value)),
]);
const COLOUR_ROWS: SurfaceComponentProps['Table']['rows'] = SEMANTIC.map((token) => [
  code(token),
  code(THEME.semanticLight[token] ?? ''),
  code(THEME.semanticDark[token] ?? ''),
  tokenClass(token),
]);

const valueSection = (id: string): readonly Entry[] => {
  if (id === 'tokens') {
    return [
      prose('tokens-note', [paragraph('A primitive is a raw value. A semantic role names the intent. A component token names a part. Components read roles and component tokens, never a primitive.')]),
      numbered('tokens-chain', 'Three layers', ['--color-primary-600 — primitive', '--color-primary — semantic role', '--card-pad — component token']),
    ];
  }
  if (id === 'colour') {
    return [
      prose('colour-note', [paragraph('Every role is computed from the brand hues. The same role has a light and a dark value. The action family copies the role the `action` axis names, so a page reads one click fill.')]),
      prose('colour-contract', [paragraph('The class column is the token contract: `ink` tokens carry text, icons, SVG fill/stroke, borders, and swatches (`--text-*`, `--on-*` on their paired fill or container, `--color-<role>-fg`); `illustration` tokens (`--brand-*`, `--art-*`) paint art marks at 3:1. A `fill` (`--color-<role>`) is a field behind `--on-<role>`, keeps its light value in dark mode, and is never text, icon, SVG fill/stroke, border, or standalone swatch: use `--color-<role>-fg` or an illustration token instead. A local art-ink alias must resolve to an ink or illustration token, never a fill. `contrastReport` lists the declared floors; visible art marks hold 3:1 against their backdrop.')]),
      specimen('colour-specimen', 'reference-colour'),
      disclosure('colour-all', `All ${String(SEMANTIC.length)} semantic colour roles`, 'light and dark', 'colour-table'),
      table('colour-table', { label: 'Semantic colour roles', columns: ['Token', 'Light', 'Dark', 'Usage / Class'], rows: COLOUR_ROWS, size: 'sm', surface: 'none' }),
    ];
  }
  if (id === 'accessibility') {
    return [
      prose('accessibility-note', [paragraph('The guarantees are system properties. A component inherits them; a page does not re-argue them.')]),
      features('accessibility-facts', 'Guarantees', GUARANTEES, 2),
    ];
  }
  if (id === 'palettes') {
    return [
      prose('palettes-note', [paragraph('Each role owns a generated scale. The CTA pair sits outside the ramp and is solved for contrast. The `chroma` axis sets each role’s saturation: zero is an achromatic brand, not a list of hex overrides. The `action` axis picks which role’s pair the page reads.')]),
      specimen('palettes-specimen', 'reference-palettes'),
    ];
  }
  if (id === 'type') {
    return [
      prose('type-note', [paragraph('One role per size. A role carries its own size, leading, tracking, and weight. A component does not read the five tokens: it reads one composite style, `--text-<style>`, which joins one scale role to one voice. Posture is ' + MERLIN.fonts.posture + ': it decides which voices a preset may use.')]),
      table('type-styles', { label: 'Text styles', columns: ['Token', 'Scale', 'Voice', 'Size / leading', 'When'], rows: TYPE_STYLE_ROWS, size: 'sm' }),
      specimen('type-specimen', 'reference-type'),
      table('type-roles', { label: 'Type roles', columns: ['Token', 'Size', 'Leading', 'Tracking', 'Weight'], rows: TYPE_ROLE_ROWS, size: 'sm' }),
      table('type-weights', { label: 'Named weights', columns: ['Token', 'Value'], rows: WEIGHT_ROWS, size: 'sm' }),
      specimen('space-specimen', 'reference-space'),
      specimen('radii-specimen', 'reference-radii'),
    ];
  }
  if (id === 'kits') {
    return [
      prose('kits-note', [paragraph(`${String(MERLIN.icons.canonical.length)} canonical glyph names, one drawing per kit. The studio swaps the kit without changing the markup.`)]),
      specimen('kits-specimen', 'reference-icons'),
      table('kits-sizes', { label: 'Icon size scale', columns: ['Token', 'Base value'], rows: ICON_SIZE_ROWS, size: 'sm' }),
    ];
  }
  if (id === 'surfaces') {
    return [
      specimen('surfaces-specimen', 'reference-surfaces'),
      prose('surfaces-note', [paragraph('The surface ladder is ordered: `--surface-1` is the page, `--surface-5` the most subtle step. Depth is one elevation level, never a component-owned shadow. A level that names a surface is tonal elevation. A level whose shadow paints an outer layer also emits a derived cast: the same rung as a `drop-shadow`, for a contour that cannot wear a box-shadow.')]),
      table('surfaces-elevation', { label: 'Elevation ladder', columns: ['Token', 'Light', 'Dark'], rows: ELEVATION_ROWS, size: 'sm' }),
      prose('surfaces-state-note', [paragraph('One multiplier per interaction state. A component composites the state over its own container with `color-mix`, so one value works on every surface and every hue.')]),
      table('surfaces-states', { label: 'State layers', columns: ['Token', 'Multiplier'], rows: STATE_ROWS, size: 'sm' }),
      specimen('surfaces-motion', 'reference-motion-dot'),
    ];
  }
  throw new Error(`reference values: no body for "${id}"`);
};

/* ---------- Rules ---------- */

const AXIS_SPEC = MERLIN.axes.config;
const THEME_AXES = MERLIN.axes.runtime;
const PACK_LABELS = MERLIN.packs.map((pack) => pack.label).join(', ');
const KIT_LABELS = MERLIN.iconKits.map((kit) => kit.label).join(', ');
const DEFAULT_PACK = MERLIN.packs.find((pack) => pack.id === MERLIN.defaultPack) ?? MERLIN.packs[0];

const AXIS_COPY: Record<string, { label: string; values: string; owner: string } | undefined> = {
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
const axisCopy = (key: string) => {
  const copy = AXIS_COPY[key];
  if (!copy) throw new Error(`Rules: missing axis copy for "${key}"`);
  return copy;
};
for (const key of Object.keys(THEME_AXES)) axisCopy(key);

const AXIS_ROWS: SurfaceComponentProps['Table']['rows'] = Object.entries(THEME_AXES).map(([key, attribute]) => {
  const copy = axisCopy(key);
  return [
    copy.label,
    code(attribute),
    `${copy.values} — ${copy.owner}`,
  ];
});
const CONFIG_ROWS: SurfaceComponentProps['Table']['rows'] = AXIS_SPEC.map((axis) => [
  axis.label,
  axis.values,
  code(`${axis.path} · ${axis.validator}`),
]);
const LADDER_ROWS: SurfaceComponentProps['Table']['rows'] = MERLIN.system.precedence.map((row, index) => [
  String(index + 1).padStart(2, '0'),
  row.level,
  code(row.setBy),
  code(row.example),
]);
const gateLabel = (gate: string | string[]): string =>
  typeof gate === 'string' ? gate : gate.join(', ');
const RULE_ROWS: SurfaceComponentProps['Table']['rows'] = Object.entries(MERLIN.rules).map(([id, rule]) => {
  const bound = 'roles' in rule
    ? rule.roles.map(({ property, tokens }) => `${property} → ${tokens}`).join('; ')
    : 'bound' in rule ? rule.bound : '';
  return [code(id), rule.statement, bound, gateLabel(rule.gate)];
});
const LAYERS = MERLIN.axes.layers;

const ruleSection = (id: string): readonly Entry[] => {
  if (id === 'axes') {
    return [
      prose('axes-note', [paragraph('Two layers. Root attributes switch a resolved face. Config axes hold the values a pack, a brand, or a lab control writes.')]),
      table('axes-runtime', { label: 'Root attributes', columns: ['Axis', 'Attribute', 'Values and owner'], rows: AXIS_ROWS, size: 'sm' }),
      prose('axes-config-note', [paragraph(`${String(AXIS_SPEC.length)} config axes in ${String(MERLIN.axes.groups.length)} groups. Every one validates on the way in. An unknown key throws; an unsafe value drops.`)]),
      table('axes-config', { label: 'Config axes', columns: ['Axis', 'Values', 'Path and validator'], rows: CONFIG_ROWS, size: 'sm' }),
    ];
  }
  if (id === 'precedence') {
    return [
      prose('precedence-note', [paragraph('Two orders answer two questions. The merge order decides the value. The CSS layer order decides which authored rule wins.')]),
      table('precedence-ladder', { label: 'Override ladder', columns: ['#', 'Level', 'Set by', 'Example'], rows: LADDER_ROWS, size: 'sm' }),
      numbered('precedence-layers', 'CSS layer order', LAYERS),
      prose('precedence-explain', [paragraph('The order is declared once in axes.ts. Specificity cannot reorder it. Pack and reader values are merged in JavaScript, then written into the generated sheet, so they own no CSS layer. The three authored layers are the seam for hand-authored overrides.')]),
    ];
  }
  if (id === 'design-rules') {
    return [
      prose('design-rules-note', [paragraph('One module owns each statement and its bound. The generated contract carries the same object at `rules`, so this table and the tests cannot drift.')]),
      table('design-rules-table', { label: 'Design rules', columns: ['Rule', 'Statement', 'Bound', 'Enforced by'], rows: RULE_ROWS, size: 'sm' }),
    ];
  }
  if (id === 'runtime') {
    const cards = MERLIN.system.runtime.map((step, index) => {
      const cardId = `runtime-${String(index)}`;
      return [
        [cardId, {
          type: 'Card',
          props: { title: step.title, titleAs: 'h4', titleSize: 'sm' },
          children: [`${cardId}-body`],
        }],
        [`${cardId}-body`, {
          type: 'Prose',
          props: { blocks: [paragraph(step.body)] },
          children: [],
        }],
      ] as const;
    });
    return [
      prose('runtime-note', [paragraph('Three moments. One brand writer.')]),
      ['runtime-grid', { type: 'Grid', props: { columns: 3 }, children: MERLIN.system.runtime.map((_, index) => `runtime-${String(index)}`) }],
      ...cards.flat(),
      prose('runtime-share', [paragraph('The lab and the home kit section share this store. They cannot drift.')]),
    ] as Entry[];
  }
  if (id === 'guards') {
    return [
      table('guards-table', {
        label: 'Safety rails',
        columns: ['Guard', 'What it stops'],
        rows: MERLIN.system.rails.map(([guard, what]) => [guard, what]),
        size: 'sm',
      }),
    ];
  }
  throw new Error(`reference rules: no body for "${id}"`);
};

/* ---------- Seams ---------- */

const seamSection = (id: string): readonly Entry[] => {
  if (id !== 'extension-points') throw new Error(`reference seams: no body for "${id}"`);
  return [
    prose('seam-note', [paragraph('Each row is a supported seam. Use the first row that fits the need. Larger seams carry more validation.')]),
    table('seam-table', {
      label: 'Extension points',
      columns: ['Need', 'Seam', 'Where', 'Guard'],
      rows: MERLIN.system.seams.map((row) => [row.need, code(row.seam), code(row.where), row.guard]),
      size: 'sm',
    }),
    prose('seam-gaps', [
      {
        kind: 'p',
        runs: [
          `${String(MERLIN.system.limits.length)} gaps remain. `,
          { link: { href: '/design-system/reference/operating/#limits', text: 'Read the known gaps' } },
          '.',
        ],
      },
    ]),
  ];
};

/* ---------- Customize ---------- */

const TOKEN_SEAMS = MERLIN.system.seams.filter((row) => row.scope === 'token');
const recipeBody = (example: string) => example.trim().replace(/^\{\s*/, '').replace(/\s*\}$/, '');
const RECIPES = MERLIN.axes.groups.map((group) => {
  const axes = AXIS_SPEC.filter((axis) => axis.group === group);
  const body = axes.map((axis) => `  ${recipeBody(axis.example)}`).join(',\n');
  return { group, keys: axes.map((axis) => axis.key), sample: `{\n${body}\n}` };
});
const LAYOUT_ROWS: SurfaceComponentProps['Table']['rows'] = Object.entries(THEME.layoutSemantic).map(([token, value]) => [
  code(token),
  code(value),
]);
const MEASURE_ROWS: SurfaceComponentProps['Table']['rows'] = Object.entries(THEME.measureSemantic).map(([token, value]) => [
  code(token),
  code(value),
]);
const RESPONSIVE_ROWS: SurfaceComponentProps['Table']['rows'] = Object.entries(THEME.layout.responsive).map(([breakpoint, rung]) => [
  code(`@media (min-width: ${THEME.layout.breakpoints[breakpoint] ?? ''})`),
  code(rung.columns !== undefined ? `--grid-columns: ${String(rung.columns)}` : '—'),
  code(rung.gutter ?? '—'),
]);
const MOTION_ROWS: SurfaceComponentProps['Table']['rows'] = [
  ...Object.entries(THEME.motion.durations).map(([key, value]) => [code(`--motion-${key}`), code(value)]),
  ...Object.entries(THEME.motion.easing).map(([key, value]) => [code(`--ease-${key}`), code(value)]),
];

const customizeSection = (id: string): readonly Entry[] => {
  if (id === 'customize') {
    return [
      prose('customize-note', [paragraph('One axis, three writers. Pick the writer that matches how long the change must last.')]),
      table('customize-writers', {
        label: 'Runtime writers',
        columns: ['Route', 'Writes', 'Covers'],
        rows: MERLIN.system.writers.map((row) => [row.route, code(row.writes), row.scope]),
        size: 'sm',
      }),
      prose('customize-apply', [paragraph('All three reach `applyTheme()`. One writer sets the attributes, regenerates the sheet, and persists the brand.')]),
    ];
  }
  if (id === 'overrides') {
    return [
      prose('overrides-note', [paragraph('Use the smallest layer that answers the need. Each rung carries more validation than the one above it.')]),
      table('overrides-ladder', {
        label: 'Override ladder',
        columns: ['#', 'Level', 'Example', 'Why'],
        rows: MERLIN.system.precedence.map((step, index) => [
          String(index + 1).padStart(2, '0'),
          step.level,
          code(step.example),
          step.why,
        ]),
        size: 'sm',
      }),
    ];
  }
  if (id === 'recipes') {
    const entries = RECIPES.flatMap((recipe, index) => {
      const disclosureId = `recipe-${String(index)}`;
      return [
        [disclosureId, {
          type: 'Disclosure',
          props: { label: recipe.group, meta: recipe.keys.join(' · ') },
          children: [`${disclosureId}-code`],
        }],
        [`${disclosureId}-code`, {
          type: 'CodeBlock',
          props: { code: recipe.sample, language: 'json', surface: 'none' },
          children: [],
        }],
      ] as const;
    });
    return [
      prose('recipes-note', [paragraph('One config block per axis family. Pass it to a pack, or import it as brand JSON.')]),
      ...entries,
    ] as Entry[];
  }
  if (id === 'grid') {
    return [
      prose('grid-note', [paragraph('`layout.ts` emits one utility: a container, a column track, and one span class per column. A child that names no span takes one column. Below the stack rung every child takes the row. A rung in `layout.responsive` redefines `--grid-columns` or `--layout-gutter` from a named breakpoint up, so a pack can step 4 → 8 → 12 columns. Placement spans never carry text width: text fills its slot, and the opt-in `measure` axis emits `--measure-<role>` in `ch` only when a pack sets a role cap on the `data-measure` role of a text part.')]),
      specimen('grid-specimen', 'reference-grid'),
      table('grid-layout', { label: 'Resolved layout tokens', columns: ['Token', 'Value'], rows: LAYOUT_ROWS, size: 'sm' }),
      ...(RESPONSIVE_ROWS.length > 0
        ? [table('grid-responsive', { label: 'Responsive rungs', columns: ['Query', 'Columns', 'Gutter'], rows: RESPONSIVE_ROWS, size: 'sm' })]
        : []),
      table('measure-tokens', { label: 'Resolved reading caps', columns: ['Token', 'Value'], rows: MEASURE_ROWS, size: 'sm' }),
    ];
  }
  if (id === 'motion') {
    return [
      prose('motion-note', [paragraph('Four base durations, two ambient durations, and four curves. A component reads the token; a page never names a time. Hover or focus the track to run the base duration on the standard curve.')]),
      specimen('motion-specimen', 'reference-motion'),
      table('motion-table', { label: 'Motion tokens', columns: ['Token', 'Value'], rows: MOTION_ROWS, size: 'sm' }),
    ];
  }
  if (id === 'component-seams') {
    return [
      prose('seam-note', [paragraph('A component token is a declared custom property. One class or one style attribute retunes it for a whole region; the recipe stays untouched.')]),
      specimen('seam-specimen', 'reference-seam-card'),
      table('seam-table', {
        label: 'Token seams',
        columns: ['Need', 'Seam', 'Guard'],
        rows: TOKEN_SEAMS.map((row) => [row.need, code(row.seam), row.guard]),
        size: 'sm',
      }),
      prose('seam-link', [
        {
          kind: 'p',
          runs: [
            'The full seam ladder lives under ',
            { link: { href: '/design-system/reference/seams/#extension-points', text: 'extension points' } },
            '.',
          ],
        },
      ]),
    ];
  }
  throw new Error(`reference customize: no body for "${id}"`);
};

/* ---------- Agent ---------- */

const READS = MERLIN.system.readOrder;
const STANCE = MERLIN.system.stance;
/* The first generate run compiles the surface before the new model is on
   disk. An absent list still validates the tree; the next read fills it. */
const COMMANDS = MERLIN.system.commands;
const CONSTRAINTS = MERLIN.system.constraints;

const agentSection = (id: string): readonly Entry[] => {
  if (id === 'agent-workflow') {
    return [
      prose('workflow-note', [paragraph('Read three artifacts in order. Then edit the file that owns the value and regenerate.')]),
      table('workflow-reads', {
        label: 'Agent read order',
        columns: ['Artifact', 'Why'],
        rows: READS.map((read) => [code(read.path), read.why]),
        size: 'sm',
      }),
      prose('workflow-edit', [paragraph('Change the value in `packages/theme/tokens.ts`, then run `npm run generate`. A diff in a generated file means the edit landed in the wrong place. The skill at `.agents/skills/merlin-design-system/` routes the same workflow.')]),
      prose('workflow-guards', [
        {
          kind: 'p',
          runs: [
            'The authored system prose is checked too: every path, command, token, and symbol named in it resolves against the tree, or the build fails. Every other guard, from pack validation to style-output rules, is in the ',
            { link: { href: '/design-system/reference/rules/#guards', text: 'reference' } },
            '.',
          ],
        },
      ]),
    ];
  }
  if (id === 'agent-guards') {
    return [
      prose('guards-note', [paragraph(`${String(CONSTRAINTS.length)} constraints bind every edit. Each one stops a second source of a value.`)]),
      ...(CONSTRAINTS.length > 0
        ? [prose('guards-list', [{ kind: 'ol', items: CONSTRAINTS.map((constraint) => inlineRuns(constraint)) }])]
        : []),
      features('guards-stance', 'Stance', STANCE.map((item) => ({ title: item.lead, body: item.body })), 2),
    ];
  }
  if (id === 'commands') {
    return [
      ...(COMMANDS.length > 0
        ? [table('commands-table', {
            label: 'Commands',
            columns: ['Command', 'What it does'],
            rows: COMMANDS.map(({ command, what }) => [code(command), what]),
            size: 'sm',
          })]
        : [prose('commands-none', [paragraph('Run `npm run generate` after an edit.')])]),
      prose('commands-link', [
        {
          kind: 'p',
          runs: [
            'The ',
            { link: { href: '/design-system/reference/operating/#workflow', text: 'verification ladder' } },
            ' names the order.',
          ],
        },
      ]),
    ];
  }
  throw new Error(`reference agent: no body for "${id}"`);
};

/* ---------- Operating ---------- */

const operatingSection = (id: string): readonly Entry[] => {
  if (id === 'limits') {
    return [
      prose('limits-note', [paragraph(`${String(MERLIN.system.limits.length)} gaps remain. They stay here so a reader does not look for a control that does not exist.`)]),
      features('limits-list', 'Known gaps', MERLIN.system.limits.map((item) => ({ title: item.lead, body: item.body })), 2),
    ];
  }
  if (id === 'workflow') {
    return [
      prose('workflow-note', [paragraph('`npm run generate` rewrites every artifact. `npm run build` regenerates, prerenders, typechecks, and runs the engine and render tests. Run `npm run test:pages` after the build; the suite serves the built client.')]),
      prose('workflow-counts', [paragraph('The page tests count the catalog, every tier, and the reference tables. Add a showcase and one catalog row; the counts follow. Each gate checks an artifact: the generated sheet, the parsed manifest, the rendered page, or a resolved claim.')]),
    ];
  }
  throw new Error(`reference operating: no body for "${id}"`);
};

const BODIES: Record<string, ((id: string) => readonly Entry[]) | undefined> = {
  values: valueSection,
  rules: ruleSection,
  seams: seamSection,
  customize: customizeSection,
  agent: agentSection,
  operating: operatingSection,
};

/* Build each section as a nested DocBlock. The body entries stay flat; the
   referenced set separates top-level content from elements owned by another
   element, so nesting mirrors the flat graph exactly (single parent). */
const sectionNode = (domain: (typeof REFERENCE_DOMAINS)[number], section: { id: string; label: string }): NestedElement => {
  const body = BODIES[domain.id];
  if (!body) throw new Error(`reference: no body for "${domain.id}"`);
  const content = body(section.id);
  const map = new Map<string, SurfaceElement>(content);
  const referenced = new Set(
    content.flatMap(([, element]) => [
      ...(element.children ?? []),
      ...Object.values(element.slots ?? {}).flatMap((ids) => ids ?? []),
    ]),
  );
  const topLevel = content.filter(([id]) => !referenced.has(id));

  const buildNode = (id: string): NestedElement => {
    const element = map.get(id);
    if (!element) throw new Error(`reference ${domain.id}: missing element "${id}"`);
    const slots = element.slots
      ? Object.fromEntries(
          Object.entries(element.slots).map(([slot, ids]) => [slot, ids.map(buildNode)]),
        )
      : undefined;
    return {
      id,
      type: element.type,
      props: element.props,
      children: (element.children ?? []).map(buildNode),
      ...(slots !== undefined ? { slots } : {}),
    } as NestedElement;
  };

  return {
    id: section.id,
    type: 'DocBlock',
    props: { id: section.id, title: section.label },
    children: topLevel.map(([id]) => buildNode(id)),
  };
};

const domainSurface = (domain: (typeof REFERENCE_DOMAINS)[number]) =>
  defineNestedSurface({
    id: `design-system-reference-${domain.id}`,
    primaryAction: '/design-system/reference/',
    frame: 'document',
    root: {
      id: 'page',
      type: 'PageFrame',
      props: {},
      children: [
        {
          id: 'top',
          type: 'PageHeader',
          props: {
            id: 'top',
            level: 1,
            spacing: 'hero',
            title: domain.label,
            lead: domain.lead,
          },
          children: [
            {
              id: 'top-back',
              type: 'Prose',
              props: {
                blocks: [{
                  kind: 'p',
                  runs: [{ link: { href: '/design-system/reference/', text: '← All reference' } }],
                }],
              },
              children: [],
            },
          ],
        },
        ...domain.sections.map((section) => sectionNode(domain, section)),
      ],
    },
  });

export const referenceDomains = REFERENCE_DOMAINS.map(domainSurface);

export const surfaces = referenceDomains;
