import type { CSSProperties } from 'react';
import { ART_SCENE_MARKERS, ArtScene, Badge, Surface } from '@merlin/ui';
import { Icon } from '../../components/Icon';

/* The mark is the one source. Tokens (atoms) and production components orbit
   it like a spell; every chip is a real kit part or a live token, never a
   drawing of one. Phase matches the resting angle, so reduced motion keeps
   the same composition without animating. */

type Lane = 'outer' | 'inner';
/* Drift and twinkle run on their own clocks with per-part tempos, so secondary
   motion never locks into one carousel rhythm; the base lane angle stays shared
   to keep neighbors from overtaking. */
type Tempo = { drift: number; twinkle?: number };

const COMPONENTS = [
  { label: 'Button', icon: 'lightning', lane: 'outer', start: 20, lean: -4, drift: 1 },
  { label: 'Card', icon: 'frame-corners', lane: 'outer', start: 110, lean: 3, drift: 1.18 },
  { label: 'Badge', icon: 'check-circle', lane: 'outer', start: 200, lean: -3, drift: 0.86 },
  { label: 'Input', icon: 'pencil-simple', lane: 'outer', start: 290, lean: 4, drift: 1.09 },
] as const satisfies ReadonlyArray<{
  label: string; icon: string; lane: Lane; start: number; lean: number; drift: number;
}>;

const ATOMS = [
  { kind: 'color', lane: 'inner', start: 40, drift: 0.91 },
  { kind: 'type', lane: 'inner', start: 130, drift: 1.12 },
  { kind: 'radius', lane: 'inner', start: 220, drift: 0.95 },
  { kind: 'space', lane: 'inner', start: 310, drift: 1.2 },
] as const satisfies ReadonlyArray<{ kind: string; lane: Lane; start: number; drift: number }>;

const SPARKS = [
  { lane: 'outer', start: 65, drift: 0.82, twinkle: 0.74 },
  { lane: 'outer', start: 245, drift: 1.24, twinkle: 1.12 },
  { lane: 'inner', start: 170, drift: 0.9, twinkle: 0.88 },
  { lane: 'inner', start: 350, drift: 1.15, twinkle: 1.3 },
] as const satisfies ReadonlyArray<{ lane: Lane; start: number; drift: number; twinkle: number }>;

const ORNAMENTS = ['star-1', 'crescent-1', 'star-2', 'crescent-2', 'star-3'] as const;

const part = (name: string) => ({ [ART_SCENE_MARKERS.part]: name });

const pose = (start: number, lane: Lane, tempo: Tempo, lean = 0): CSSProperties => ({
  '--start': `${start}deg`,
  '--lean': `${lean}deg`,
  /* Outer spends --motion-orbit, inner spends --motion-drift. Reversed inner
     lanes enter the reversed keyframe at 1 - start/360 so t=0 matches --start,
     the same angle reduced motion freezes at. */
  '--phase': `${lane === 'inner' ? start / 360 - 1 : -start / 360}`,
  '--wobble-phase': `${(start * 2) % 360}deg`,
  '--drift-tempo': `${tempo.drift}`,
  '--twinkle-tempo': `${tempo.twinkle ?? 1}`,
} as CSSProperties);

function Atom({ kind }: { kind: string }) {
  return (
    <Surface surface="plate" className="orbit__atom">
      {kind === 'color' ? <span className="orbit__swatch" /> : null}
      {kind === 'type' ? <span className="orbit__sample">Aa</span> : null}
      {kind === 'radius' ? <span className="orbit__shape" /> : null}
      {kind === 'space' ? <span className="orbit__bar" /> : null}
    </Surface>
  );
}

export function MarkOrbit() {
  return (
    <div className="orbit-frame">
      <ArtScene
        id="source"
        label="The Merlin mark conjures its tokens and components into orbit"
        framed={false}
      >
        <div className="orbit">
          <span className="orbit__halo" aria-hidden="true" />
          <span className="orbit__ring orbit__ring--outer" aria-hidden="true" />
          <span className="orbit__ring orbit__ring--inner" aria-hidden="true" />
          {ATOMS.map((atom) => (
            <div
              key={atom.kind}
              className={`orbit__orbiter orbit__orbiter--${atom.lane}`}
              style={pose(atom.start, atom.lane, atom)}
              aria-hidden="true"
              {...part(atom.kind)}
            >
              <Atom kind={atom.kind} />
            </div>
          ))}
          {COMPONENTS.map((entry) => (
            <div
              key={entry.label}
              className={`orbit__orbiter orbit__orbiter--${entry.lane}`}
              style={pose(entry.start, entry.lane, entry, entry.lean)}
              aria-hidden="true"
              {...part(entry.label)}
            >
              <Badge variant="primary" icon={<Icon name={entry.icon} />}>{entry.label}</Badge>
            </div>
          ))}
          {SPARKS.map((spark) => (
            <svg
              key={`${spark.lane}-${spark.start}`}
              className={`orbit__orbiter orbit__orbiter--${spark.lane} orbit__star`}
              style={pose(spark.start, spark.lane, spark)}
              viewBox="0 0 24 24"
              aria-hidden="true"
              {...part(`spark-${spark.start}`)}
            >
              <path d="M12 1.5 L14.1 9.9 L22.5 12 L14.1 14.1 L12 22.5 L9.9 14.1 L1.5 12 L9.9 9.9 Z" />
            </svg>
          ))}
          <span className="orbit__core-glow" aria-hidden="true" />
          <div className="orbit__core" aria-hidden="true">
            <svg
              className="orbit__mark"
              viewBox="0 0 64 64"
              aria-hidden="true"
              {...{ [ART_SCENE_MARKERS.occluder]: 'mark' }}
            >
              {/* Parts come from one mark source; each gets its own slow idle
                  motion. The hat stays mirrored as one group. */}
              <g className="orbit__mark-hat">
                <g transform="translate(64,0) scale(-1,1)">
                  <g className="orbit__mark-brim"><use href="#merlin-mark-hat-brim" /></g>
                  <g className="orbit__mark-cone"><use href="#merlin-mark-hat-cone" /></g>
                </g>
              </g>
              <g className="orbit__mark-m"><use href="#merlin-mark-m" /></g>
              {ORNAMENTS.map((name) => (
                <g key={name} className={`orbit__mark-ornament orbit__mark-ornament--${name}`}>
                  <use href={`#merlin-mark-${name}`} />
                </g>
              ))}
            </svg>
          </div>
        </div>
      </ArtScene>
    </div>
  );
}
