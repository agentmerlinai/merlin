import type { CSSProperties } from 'react';
import { computeTheme, COLOR_ROLES } from '@merlin/theme';
import { AXIS_SPEC } from '@merlin/theme/axis-spec';
import { PACK_KEYS, THEME_PACKS } from '@merlin/theme/packs';
import { Badge, Button } from '@merlin/ui';
import { DocsShell } from '../../components/DocsShell';
import { siteHref } from '../../data/site';

/* Every card is the engine's real output for one pack, applied as a scoped
   custom-property block. Nothing here restates a token: change a pack and the
   page follows. The declared-axis count is read from the pack itself, so the
   fidelity claim cannot drift from the data. */
type BrandCard = {
  id: string;
  label: string;
  preset: string;
  declared: string[];
  light: CSSProperties;
  dark: CSSProperties;
};

const SURFACES = ['1', '2', '3', '4', '5'];

function varsFor(map: Record<string, string>): CSSProperties {
  return map as unknown as CSSProperties;
}

function card(id: string): BrandCard {
  const pack = THEME_PACKS[id];
  const theme = computeTheme(pack.config);
  return {
    id,
    label: pack.label,
    preset: pack.config.families?.preset ?? 'monaspace',
    declared: Object.keys(pack.config),
    light: varsFor({ ...theme.primitives, ...theme.componentSemantic, ...theme.semanticLight }),
    dark: varsFor({ ...theme.primitives, ...theme.componentSemantic, ...theme.semanticDark }),
  };
}

function Strip() {
  return (
    <div className="brand-strip">
      {SURFACES.map((step) => (
        <span key={step} className="brand-surface" style={{ background: `var(--surface-${step})` }} />
      ))}
      {COLOR_ROLES.map((role) => (
        <span key={role} className="brand-role" style={{ background: `var(--color-${role})` }} title={role} />
      ))}
    </div>
  );
}

function Specimen() {
  return (
    <div className="brand-specimen">
      <p className="brand-display">Aa</p>
      <p className="brand-body">
        The quick brown fox jumps over the lazy dog.
      </p>
      <p className="brand-label">Label · one scale, one name per value</p>
      <div className="brand-controls">
        <Button>Action</Button>
        <Button variant="outline" size="sm">
          Secondary
        </Button>
        <Badge dot>Badge</Badge>
      </div>
    </div>
  );
}

export default function DesignSystemBrandsPage() {
  const brands = PACK_KEYS.map(card);

  return (
    <DocsShell current="design-system-brands">
      <section className="ds-hero ds-hero--child">
        <div className="wrap">
          <p className="eyebrow">Merlin design system / Brands</p>
          <h1>{brands.length} brands, one engine.</h1>
          <p className="hero-sub">
            Established systems and brands built on this one. Each card is the live
            engine output for that pack: surfaces, role colours, the type scale,
            corners, depth, and the components under it.
          </p>
          <p className="ds-back">
            <a href={siteHref('/design-system/')}>← Back to the story</a>
          </p>
        </div>
      </section>

      <section className="ds-brands">
        <div className="wrap">
          <p className="ds-brands-note">
            A pack declares axes; the engine computes the rest. Each card names how
            many of the {AXIS_SPEC.length} axes that pack sets. Faces and icons a brand
            does not license are substituted, and each pack names its substitution in
            its header.
          </p>

          <div className="brand-grid">
            {brands.map((brand) => (
              <article className="brand-card" key={brand.id}>
                <header className="brand-head">
                  <h2>{brand.label}</h2>
                  <p className="brand-meta">
                    <code>{brand.id}</code> ·{' '}
                    {brand.declared.length === 0
                      ? `computed default · ${AXIS_SPEC.length} axes inherited`
                      : `${brand.declared.length}/${AXIS_SPEC.length} axes`}{' '}
                    · {brand.preset}
                  </p>
                </header>

                <div className="brand-scope" style={brand.light}>
                  <Strip />
                  <Specimen />
                </div>

                <div className="brand-scope brand-scope--dark" style={brand.dark}>
                  <Strip />
                  <Specimen />
                </div>

                <ul className="brand-axes">
                  {brand.declared.map((axis) => (
                    <li key={axis}>{axis}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>
    </DocsShell>
  );
}
