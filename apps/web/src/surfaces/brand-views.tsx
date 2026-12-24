import type { ReactNode } from 'react';
import { computeTheme, COLOR_ROLES, SEPARATION_PAIRS } from '@merlin/theme';
import { AXIS_SPEC } from '@merlin/theme/axis-spec';
import { PACK_KEYS, THEME_PACKS } from '@merlin/theme/packs';
import { Badge, Button } from '@merlin/ui';
import type { BrandView } from '@merlin/surface';

/* Every card is the engine's real output for one pack. The surface names a
   pack id; this registry resolves the theme and hands the package the two
   visual nodes and the scoped custom-property blocks. */

const SURFACES = ['1', '2', '3', '4', '5'];

const roleOf = (token: string): string => token.replace(/^--color-/, '').replace(/-(?:container|fg)$/, '');
const familyOf = (token: string): string => token.endsWith('-container') ? 'container' : 'ink';
const inkOf = (token: string): string => token.endsWith('-container') ? token.replace(/-container$/, '-fg') : token;

/* The pair row is the relationship contract made visible. Two tones the kit may
   compose as one meaning sit side by side, so a pack that resolves them to one
   colour shows that collapse in a still. The label is text: the row never asks
   the swatch colour alone to carry the names. */
const pairRow = (
  <div className="brand-pairs">
    {SEPARATION_PAIRS.map(({ a, b }) => (
      <div className="brand-pair" key={`${a}:${b}`}>
        <span className="brand-pair-name">{familyOf(a)}: {roleOf(a)} ↔ {roleOf(b)}</span>
        {[a, b].map((token) => (
          <span
            key={token}
            className="brand-pair-swatch"
            style={{ background: `var(${token})`, borderColor: `var(${inkOf(token)})` }}
            title={token}
          />
        ))}
      </div>
    ))}
  </div>
);

const strip = (
  <>
    <div className="brand-strip">
      {SURFACES.map((step) => (
        <span key={step} className="brand-surface" style={{ background: `var(--surface-${step})` }} />
      ))}
      {COLOR_ROLES.map((role) => (
        <span key={role} className="brand-role" style={{ background: `var(--color-${role})` }} title={role} />
      ))}
    </div>
    {pairRow}
  </>
);

const specimen = (
  <div className="brand-specimen">
    <p className="brand-display">Aa</p>
    <p className="brand-body">The quick brown fox jumps over the lazy dog.</p>
    <p className="brand-label">Label · one scale, one name per value</p>
    <div className="brand-controls">
      <Button>Action</Button>
      <Button variant="outline" size="sm">Secondary</Button>
      <Badge dot>Badge</Badge>
    </div>
  </div>
);

const view = (id: string): BrandView => {
  const pack = THEME_PACKS[id];
  const theme = computeTheme(pack.config);
  return {
    id,
    label: pack.label,
    preset: (pack.config.families as { preset?: string } | undefined)?.preset ?? 'monaspace',
    declared: Object.keys(pack.config),
    axisCount: AXIS_SPEC.length,
    light: { ...theme.primitives, ...theme.componentSemantic, ...theme.semanticLight },
    dark: { ...theme.primitives, ...theme.componentSemantic, ...theme.semanticDark },
    strip,
    specimen,
  };
};

export const BRAND_VIEWS: Record<string, BrandView> = Object.fromEntries(
  PACK_KEYS.map((id) => [id, view(id)]),
);

export const brandCount = PACK_KEYS.length;

export type BrandNode = ReactNode;
