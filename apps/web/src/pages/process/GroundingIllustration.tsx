/* Page-owned illustration for the grounding section. Five stations reuse the
   step icons from the split diagram above and tap the shared query rail. The
   foundation splits by half into where each ChunkHound index can live, showing
   placement and per-agent freshness instead of one hub. Station vignettes show
   each step asking ChunkHound a different question; the table below stays the
   exact reference. */

import type { ComponentType } from 'react';
import { ArtScene, Icon, Surface } from '@merlin/ui';
import { GROUNDING_STATIONS, type GroundingStation } from '../../doctrine/process.ts';

const HALVES = [
  { id: 'design', label: 'Design · humans' },
  { id: 'execution', label: 'Execution · agents' },
] as const;

/* Local is the base for both halves. Remote is a design option and CI an
   execution alternative, so each mode appears exactly once. */
const BASE_PLACEMENT = {
  id: 'local',
  tag: 'Base',
  where: 'Local',
  what: 'beside the work',
  detail: 'On this machine — for the repo and for the agent.',
} as const;

const OPTION_PLACEMENTS = [
  {
    id: 'remote',
    tag: 'Design · optional',
    where: 'Remote',
    what: 'another repo',
    detail: 'Combine with Local for microservices.',
  },
  {
    id: 'ci',
    tag: 'Execution · alternative',
    where: 'CI',
    what: 'factory pipeline',
    detail: 'Embedded in automated factory patterns.',
  },
] as const;

type Placement = typeof BASE_PLACEMENT | (typeof OPTION_PLACEMENTS)[number];

function LocalMark() {
  return (
    <svg className="grounding-svg grounding-placement__icon" viewBox="0 0 56 36" {...SVG_ATTRS}>
      <ellipse cx="12" cy="10" rx="8" ry="3" />
      <path d="M4 10v16M20 10v16" />
      <path d="M4 26a8 3 0 0 0 16 0" />
      <path d="M4 16a8 3 0 0 0 16 0" />
      <path className="grounding-dash" d="M22 18h6l4-8M28 18l6 9" />
      <rect x="32" y="4" width="18" height="12" rx="2" />
      <path d="M36 8h10M36 12h6" />
      <circle cx="41" cy="27" r="5" />
      <circle className="grounding-dot grounding-accent" cx="41" cy="27" r="1.8" />
    </svg>
  );
}

function RemoteMark() {
  return (
    <svg className="grounding-svg grounding-placement__icon" viewBox="0 0 56 36" {...SVG_ATTRS}>
      <rect x="4" y="4" width="18" height="28" rx="3" />
      <path d="M4 14h18M4 23h18" />
      <circle className="grounding-dot grounding-accent" cx="9" cy="9" r="1.6" />
      <path d="M14 9h4M9 18.5h8M9 27.5h8" />
      <path className="grounding-dash" d="M22 18h12" />
      <circle className="grounding-dot grounding-accent" cx="28" cy="18" r="1.8" />
      <rect x="34" y="8" width="18" height="20" rx="2" />
      <path d="M38 14h10M38 19h7M38 24h9" />
    </svg>
  );
}

function CiMark() {
  return (
    <svg className="grounding-svg grounding-placement__icon" viewBox="0 0 56 36" {...SVG_ATTRS}>
      <circle cx="5" cy="18" r="2.5" />
      <path d="M7.5 18H17M39 18h8.5" />
      <ellipse cx="28" cy="11" rx="11" ry="4" />
      <path d="M17 11v14M39 11v14" />
      <path d="M17 25a11 4 0 0 0 22 0" />
      <path d="M17 18a11 4 0 0 0 22 0" />
      <circle className="grounding-dot grounding-accent" cx="50" cy="18" r="2.5" />
    </svg>
  );
}

const PLACEMENT_MARKS = {
  local: LocalMark,
  remote: RemoteMark,
  ci: CiMark,
} as const;

const SVG_ATTRS = { 'aria-hidden': true, focusable: 'false' } as const;

function ResearchArt() {
  return (
    <svg className="grounding-svg grounding-art__draw" viewBox="0 0 168 96" {...SVG_ATTRS}>
      <rect x="8" y="12" width="58" height="72" rx="4" />
      <path d="M18 28h28M18 38h18M18 48h32M18 58h22M18 68h26" />
      <path className="grounding-dash" d="M66 48h16" />
      <path d="M96 12v72" />
      <circle cx="96" cy="24" r="3.5" />
      <circle cx="96" cy="44" r="3.5" />
      <circle cx="96" cy="64" r="3.5" />
      <path d="M96 64h16" />
      <rect x="112" y="20" width="48" height="60" rx="4" />
      <path d="M122 34h28M122 44h18M122 64h14" />
      <circle className="grounding-dot grounding-accent" cx="96" cy="44" r="3.5" />
      <path className="grounding-accent grounding-accent--strong" d="M122 54h24" />
    </svg>
  );
}

function WebGrillArt() {
  return (
    <svg className="grounding-svg grounding-art__draw" viewBox="0 0 168 96" {...SVG_ATTRS}>
      <rect x="8" y="24" width="54" height="48" rx="4" />
      <path d="M18 38h34M18 48h24M18 58h30" />
      <path className="grounding-dash" d="M62 38C78 38 86 19 104 19" />
      <path className="grounding-dash" d="M62 48C82 48 86 47 104 47" />
      <path className="grounding-dash" d="M62 58C78 58 86 77 104 77" />
      <rect x="104" y="8" width="52" height="22" rx="3" />
      <rect x="104" y="36" width="52" height="22" rx="3" />
      <rect x="104" y="64" width="52" height="22" rx="3" />
      <path d="M112 16h32M112 22h22M112 44h32M112 50h24M112 72h28M112 78h16" />
      <circle className="grounding-dot grounding-accent" cx="104" cy="47" r="3.5" />
      <path className="grounding-accent grounding-accent--strong" d="M62 48C82 48 86 47 104 47" />
    </svg>
  );
}

function SpecCheckArt() {
  return (
    <svg className="grounding-svg grounding-art__draw" viewBox="0 0 168 96" {...SVG_ATTRS}>
      <rect x="8" y="14" width="58" height="68" rx="4" />
      <path d="M18 30h30M18 40h22M18 50h34M18 60h18M18 70h28" />
      <path className="grounding-dash" d="M66 50h48" />
      <path d="M126 10v76" />
      <circle cx="126" cy="22" r="3.5" />
      <circle cx="126" cy="50" r="3.5" />
      <circle cx="126" cy="76" r="3.5" />
      <path d="M126 36c16 0 16 12 0 12M126 62c12 0 12 10 0 10" />
      <path className="grounding-accent grounding-accent--strong" d="M18 50h34" />
      <circle className="grounding-dot grounding-accent" cx="126" cy="50" r="3.5" />
    </svg>
  );
}

function WorkflowArt() {
  const dots = [
    [12, 26], [20, 38], [28, 24], [36, 34], [44, 46],
    [12, 54], [20, 66], [28, 52], [36, 62], [44, 72],
  ] as const;
  return (
    <svg className="grounding-svg grounding-art__draw" viewBox="0 0 168 96" {...SVG_ATTRS}>
      {dots.map(([cx, cy], index) => (
        <circle
          key={`${cx}-${cy}`}
          className={index === 4 ? 'grounding-dot grounding-accent' : 'grounding-dot'}
          cx={cx}
          cy={cy}
          r={index === 4 ? 3 : 2.2}
        />
      ))}
      <path className="grounding-dash" d="M48 48C68 48 72 20 92 20" />
      <path className="grounding-dash" d="M48 48C68 48 72 48 92 48" />
      <path className="grounding-dash" d="M48 48C68 48 72 76 92 76" />
      <circle cx="92" cy="20" r="3.5" />
      <circle cx="92" cy="76" r="3.5" />
      <circle className="grounding-dot grounding-accent" cx="92" cy="48" r="3.5" />
      <path d="M104 20h46M104 76h38" />
      <path className="grounding-accent grounding-accent--strong" d="M104 48h54" />
    </svg>
  );
}

function PrReviewArt() {
  return (
    <svg className="grounding-svg grounding-art__draw" viewBox="0 0 168 96" {...SVG_ATTRS}>
      <path d="M22 12v10h124V12" />
      <circle cx="34" cy="14" r="3" />
      <circle cx="84" cy="14" r="3" />
      <circle cx="134" cy="14" r="3" />
      <rect x="20" y="34" width="128" height="52" rx="4" />
      <path d="M32 46h64" />
      <path className="grounding-dash" d="M32 56h72" />
      <path d="M32 76h58" />
      <path d="M104 46h32M110 76h26" />
      <path className="grounding-accent grounding-accent--strong" d="M32 66h76" />
      <circle className="grounding-dot grounding-accent" cx="148" cy="66" r="3.5" />
    </svg>
  );
}

const VIGNETTES: Record<GroundingStation['id'], ComponentType> = {
  research: ResearchArt,
  'web-grill': WebGrillArt,
  'spec-check': SpecCheckArt,
  'workflow-runs': WorkflowArt,
  'pr-review': PrReviewArt,
};

function IndexDrum() {
  return (
    <svg className="grounding-svg grounding-index__mark" viewBox="0 0 64 60" {...SVG_ATTRS}>
      <ellipse cx="32" cy="12" rx="30" ry="10" />
      <path d="M2 12v36M62 12v36" />
      <path d="M2 48a30 10 0 0 0 60 0" />
      <path d="M2 24a30 10 0 0 0 60 0" />
      <path d="M2 36a30 10 0 0 0 60 0" />
    </svg>
  );
}

function FreshTick() {
  return (
    <svg className="grounding-svg grounding-index__fresh" viewBox="0 0 16 16" {...SVG_ATTRS}>
      <circle cx="8" cy="8" r="6.5" />
      <path className="grounding-accent grounding-accent--strong" d="M5 8.2l2 2 4-4.2" />
    </svg>
  );
}

function PlacementContent({ placement }: { placement: Placement }) {
  const Mark = PLACEMENT_MARKS[placement.id];
  return (
    <>
      <Mark />
      <div className="grounding-placement__copy">
        <p className="grounding-placement__tag">{placement.tag}</p>
        <p className="grounding-placement__head">
          <span className="grounding-placement__where">{placement.where}</span>
          <span className="grounding-placement__what">{placement.what}</span>
        </p>
        <p className="grounding-placement__detail">{placement.detail}</p>
      </div>
    </>
  );
}

function PlacementNode({ placement }: { placement: Placement }) {
  const className = `grounding-placement__node grounding-placement__node--${placement.id}`;
  return placement.id === 'local' ? (
    <Surface surface="plate" className={className} data-mode={placement.id}>
      <PlacementContent placement={placement} />
    </Surface>
  ) : (
    <div className={className} data-mode={placement.id}>
      <PlacementContent placement={placement} />
    </div>
  );
}

function Station({ station }: { station: GroundingStation }) {
  const Art = VIGNETTES[station.id];
  return (
    <li className="grounding-station">
      <div className="grounding-station__head">
        <span className="grounding-station__icon">
          <Icon name={station.icon} />
        </span>
        <div className="grounding-station__copy">
          <p className="grounding-station__stage">{station.stage}</p>
          <p className="grounding-station__tool">{station.tool}</p>
        </div>
      </div>
      <Art />
      <p className="grounding-station__value">{station.value}</p>
      <span className="grounding-station__tap" aria-hidden="true" />
    </li>
  );
}

export function GroundingIllustration() {
  return (
    <ArtScene
      className="grounding-art"
      label="ChunkHound runs beside the process. Both halves share one local mode: the index lives beside the work, against the design repo or beside the execution agent. Design can add an optional remote index for another repo and combine both for microservices. Execution can instead embed the index in the factory CI pipeline. Each index stays current with the view of the agent that uses it, unlike a central server. Each station uses the step icon from the split diagram above."
      caption="No central server to keep the indexes in sync."
      framed={false}
    >
      <div className="grounding-scene">
        <div className="grounding-groups">
          {HALVES.map((half) => (
            <div className="grounding-group" data-half={half.id} key={half.id}>
              <p className="grounding-band">{half.label}</p>
              <ol className="grounding-stations">
                {GROUNDING_STATIONS.filter((station) => station.half === half.id).map((station) => (
                  <Station station={station} key={station.id} />
                ))}
              </ol>
            </div>
          ))}
        </div>
        <Surface className="grounding-index">
          <div className="grounding-index__intro">
            <IndexDrum />
            <div className="grounding-index__heading">
              <p className="grounding-index__label">Runs beside the work</p>
              <p className="grounding-index__grounds">
                <FreshTick />
                <span>Each index stays current with its agent&apos;s view</span>
              </p>
            </div>
          </div>
          <div className="grounding-placement">
            <PlacementNode placement={BASE_PLACEMENT} />
            <div className="grounding-placement__options">
              {OPTION_PLACEMENTS.map((placement) => (
                <PlacementNode placement={placement} key={placement.id} />
              ))}
            </div>
          </div>
        </Surface>
      </div>
    </ArtScene>
  );
}
