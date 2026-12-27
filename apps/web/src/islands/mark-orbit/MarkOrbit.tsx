import type { CSSProperties } from 'react';
import { ART_SCENE_MARKERS, ArtScene, Badge } from '@merlin/ui';
import { HERO_HARNESSES } from '../marks/harnesses';

/* The mark is the one source. Agent harnesses orbit it like a spell; every chip
   is the official mark normalised to ink tokens (see ../marks/SOURCES.md) or,
   for Codex, the plain product name — no official symbol geometry exists to
   normalise. Phase matches the resting angle, so reduced motion keeps the same
   composition without animating. */

type Lane = 'outer' | 'inner';
/* Drift runs on its own clock with per-part tempos, so secondary motion never
   locks into one carousel rhythm; the base lane angle stays shared to keep
   neighbors from overtaking. Unit dots ride the same lanes as the harnesses:
   batch dots wait on the outer road, live dots run the inner lane, one dot
   sits at the gate. */
type Tempo = { drift: number };

type Pose = { lane: Lane; start: number; lean: number; drift: number };

/* Orbit geometry keyed by the shared harness labels; the map stays total over
   HERO_HARNESSES so a renamed harness fails the type check. Inner starts sit at the
   exact midpoints between outer starts, so the frozen (reduced-motion) pose
   keeps every chip clear at phone width. */
const POSES = {
  'Claude Code': { lane: 'outer', start: 20, lean: -4, drift: 1 },
  Codex: { lane: 'outer', start: 110, lean: 3, drift: 1.18 },
  OpenCode: { lane: 'outer', start: 200, lean: -3, drift: 0.86 },
  Cline: { lane: 'outer', start: 290, lean: 4, drift: 1.09 },
  Pi: { lane: 'inner', start: 65, lean: 0, drift: 0.91 },
  'Grok Build': { lane: 'inner', start: 155, lean: 0, drift: 1.12 },
  FreeHand: { lane: 'inner', start: 245, lean: 0, drift: 0.95 },
} as const satisfies Record<(typeof HERO_HARNESSES)[number]['label'], Pose>;

type Road = 'batch' | 'live' | 'gated';
const UNITS: ReadonlyArray<{ lane: Lane; start: number; drift: number; road: Road }> = [
  { lane: 'outer', start: 155, drift: 0.82, road: 'batch' },
  { lane: 'outer', start: 245, drift: 1.24, road: 'batch' },
  { lane: 'outer', start: 335, drift: 1.12, road: 'batch' },
  { lane: 'inner', start: 110, drift: 0.9, road: 'live' },
  { lane: 'inner', start: 200, drift: 1.15, road: 'live' },
  { lane: 'inner', start: 290, drift: 1.3, road: 'gated' },
];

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
} as CSSProperties);

export function MarkOrbit() {
  return (
    <div className="orbit-frame">
      <ArtScene
        id="source"
        label="Merlin's planned fleet orbits the mark: harness chips circle the mark while batch, live, and gated units travel the lanes"
        framed={false}
      >
        <div className="orbit">
          {/* Sibling order is paint order: halo, rings, unit dots, badges,
              core glow, core mark. Dots sit above rings and below badges. */}
          <span className="orbit__halo" aria-hidden="true" />
          <span className="orbit__ring orbit__ring--outer" aria-hidden="true" />
          <span className="orbit__ring orbit__ring--inner" aria-hidden="true" />
          {UNITS.map((unit) => (
            <span
              key={`${unit.lane}-${unit.start}`}
              className={`orbit__orbiter orbit__orbiter--${unit.lane} orbit__unit orbit__unit--${unit.road}`}
              style={pose(unit.start, unit.lane, unit)}
              aria-hidden="true"
              {...part(`unit-${unit.lane}-${unit.start}`)}
            />
          ))}
          {HERO_HARNESSES.map((entry) => {
            const Logo = entry.Logo;
            const geometry = POSES[entry.label];
            return (
              <div
                key={entry.label}
                className={`orbit__orbiter orbit__orbiter--${geometry.lane}`}
                style={pose(geometry.start, geometry.lane, geometry, geometry.lean)}
                aria-hidden="true"
                {...part(entry.label)}
              >
                <Badge variant="primary" icon={Logo ? <Logo /> : undefined}>{entry.label}</Badge>
              </div>
            );
          })}
          <span className="orbit__core-glow" aria-hidden="true" />
          <div className="orbit__core" aria-hidden="true">
            <svg
              className="orbit__mark"
              viewBox="0 0 64 64"
              aria-hidden="true"
              {...{ [ART_SCENE_MARKERS.occluder]: 'mark' }}
            >
              {/* The whole mark rocks as one rigid group around the brim
                  contact point; the hat stays mirrored as one group. */}
              <g className="orbit__mark-rock">
                <g transform="translate(64,0) scale(-1,1)">
                  <use href="#merlin-mark-hat-brim" />
                  <use href="#merlin-mark-hat-cone" />
                </g>
                <g className="orbit__mark-m"><use href="#merlin-mark-m" /></g>
                {ORNAMENTS.map((name) => (
                  <g key={name} className={`orbit__mark-ornament orbit__mark-ornament--${name}`}>
                    <use href={`#merlin-mark-${name}`} />
                  </g>
                ))}
              </g>
            </svg>
          </div>
        </div>
      </ArtScene>
    </div>
  );
}
