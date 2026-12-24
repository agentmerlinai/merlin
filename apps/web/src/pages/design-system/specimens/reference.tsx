import type { ReactNode } from 'react';
import { AgentCard, Badge, Button, Card, Disclosure, Header, Icon, Prose, RailItem, RailList, Surface } from '@merlin/ui';
import { MERLIN } from '../../../docs/model.ts';

/* Design-system samples are the one place a page still writes a visual recipe:
   a specimen is registered art, selected by id from the surface. The copy and
   the values live in the model; this module only paints them. */

const THEME = MERLIN.theme;
const ICONS = MERLIN.icons.canonical;
const KITS = MERLIN.iconKits;
const SAMPLE = 'Build pages your design system owns.';

export function ColourSpecimen() {
  const tokens = Object.keys(THEME.semanticLight);
  return (
    <div className="ds-colour-specimen">
      {tokens.map((token) => (
        <div className="ds-colour-pair" key={token}>
          <code>{token}</code>
          <span className="ds-swatch-chip" style={{ background: THEME.semanticLight[token] }} aria-hidden="true" />
          <span className="ds-swatch-chip" style={{ background: THEME.semanticDark[token] }} aria-hidden="true" />
        </div>
      ))}
    </div>
  );
}

export function PalettesSpecimen() {
  return (
    <div className="ds-scales">
      {(['primary', 'accent', 'tertiary', 'neutral', 'error', 'warning', 'success'] as const).map((role) => (
        <div className="ds-scale" key={role}>
          <span className="ds-scale-name">{role}</span>
          <div className="ds-swatches" aria-hidden="true">
            {THEME.palettes[role].filter((shade) => !shade.isCTA).map((shade) => (
              <span key={shade.name} className="ds-swatch" style={{ background: shade.hex }} title={`${role}-${shade.name} ${shade.hex}`} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function TypeSpecimen() {
  return (
    <div className="ds-type">
      {Object.entries(THEME.scale.roles).map(([role, spec]) => (
        <div className="ds-type-row" key={role}>
          <code>{role}</code>
          <span style={{ fontSize: spec.size, lineHeight: spec.leading, fontWeight: spec.weight ?? 400 }}>{SAMPLE}</span>
        </div>
      ))}
    </div>
  );
}

export function SpaceSpecimen() {
  return (
    <div className="ds-space">
      {THEME.sizing.steps.map((step) => (
        <div className="ds-space-row" key={step}>
          <code>{step * 4}px</code>
          <span className="ds-space-bar" style={{ width: `calc(var(--page-u) * ${step * 4})` }} />
        </div>
      ))}
    </div>
  );
}

export function RadiiSpecimen() {
  return (
    <div className="ds-radii">
      {Object.entries(MERLIN.radius.styles).map(([key, style]) => (
        <div className="ds-radius-row" key={key}>
          <code className="ds-radius-name">{style.label}</code>
          {MERLIN.radius.keys.map((step) => (
            <div className="ds-radius" key={step}>
              <span className="ds-radius-box" style={{ borderRadius: style.scale[step] }} />
              <code>{step} · {style.scale[step]}</code>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function IconsSpecimen() {
  return (
    <div className="ds-kits">
      {KITS.map((kit) => (
        <Disclosure key={kit.id} label={kit.label} meta={`${ICONS.length} glyphs`}>
          <div className="ds-icons">
            {ICONS.map((name) => (
              <span className="ds-icon" key={name}>
                <Icon name={name} kit={kit.id} className="ds-kit-icon" />
                <code>{name}</code>
              </span>
            ))}
          </div>
        </Disclosure>
      ))}
    </div>
  );
}

export function SurfacesSpecimen() {
  return (
    <div className="ds-surfaces">
      <Surface surface="panel" className="ds-surface">panel</Surface>
      <Surface surface="well" className="ds-surface">well</Surface>
      <Surface surface="plate" className="ds-surface">plate</Surface>
    </div>
  );
}

export function MotionDotSpecimen() {
  return (
    <div className="ds-motion">
      <span className="ds-motion-dot" aria-hidden="true" />
      <span>one hand curve · reduced motion removes the move</span>
    </div>
  );
}

export function MotionTrackSpecimen() {
  return (
    <div className="ds-motion-track" tabIndex={0} role="group" aria-label="Motion sample">
      <span className="ds-motion-bar" aria-hidden="true" />
    </div>
  );
}

export function GridSpecimen() {
  const columns = THEME.layout.columns;
  return (
    <div className="ds-grid-specimen">
      <div className="ds-grid-demo grid" aria-hidden="true">
        {Array.from({ length: columns }, (_, index) => (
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
    </div>
  );
}

export function SeamCardSpecimen() {
  return (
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
  );
}

const TierPreview = ({ children }: { children: ReactNode }) => <div className="ds-row">{children}</div>;

export function BlocksPreview() {
  return (
    <TierPreview>
      <Button size="sm">Save</Button>
      <Button size="sm" variant="outline">Cancel</Button>
      <Badge variant="success" dot>live</Badge>
    </TierPreview>
  );
}

export function StructuresPreview() {
  return (
    <Card surface="plate">
      <Card.Header title="Run summary" titleAs="h4" titleSize="sm" actions={<Badge>3</Badge>} />
      <p>Three steps. One result.</p>
    </Card>
  );
}

export function CompositionsPreview() {
  return (
    <AgentCard>
      <AgentCard.Header title="Merlin" status={<Badge variant="success" dot>live</Badge>} />
      <AgentCard.Body>
        <AgentCard.Steps>
          <AgentCard.Step status="done" meta="0.8s">read · launch-plan</AgentCard.Step>
          <AgentCard.Step status="active" meta="now">check · access</AgentCard.Step>
        </AgentCard.Steps>
      </AgentCard.Body>
    </AgentCard>
  );
}

export function PagePreview() {
  return (
    <Card surface="plate">
      <Header level={3} title="One page, one outline." lead="The page tier opens the surface." />
      <Prose blocks={[{ kind: 'p', runs: ['Prose, claims, actions, and registered art.'] }]} />
    </Card>
  );
}

export function RailProof() {
  return (
    <div className="ds-rail-sizes">
      <RailList label="Corner proof" size="md">
        <RailItem index={1}>One row.</RailItem>
        <RailItem index={2}>One marker.</RailItem>
      </RailList>
    </div>
  );
}

export const REFERENCE_SPECIMENS = {
  'reference-colour': ColourSpecimen,
  'reference-palettes': PalettesSpecimen,
  'reference-type': TypeSpecimen,
  'reference-space': SpaceSpecimen,
  'reference-radii': RadiiSpecimen,
  'reference-icons': IconsSpecimen,
  'reference-surfaces': SurfacesSpecimen,
  'reference-motion-dot': MotionDotSpecimen,
  'reference-motion': MotionTrackSpecimen,
  'reference-grid': GridSpecimen,
  'reference-seam-card': SeamCardSpecimen,
  'reference-rail': RailProof,
  'story-blocks': BlocksPreview,
  'story-structures': StructuresPreview,
  'story-compositions': CompositionsPreview,
  'story-page': PagePreview,
} satisfies Record<string, () => ReactNode>;

