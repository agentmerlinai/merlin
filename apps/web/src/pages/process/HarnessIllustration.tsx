/* The harness scene compares two agent stances over one shared review
   contract. Each side labels the agent, its loop or single sweep, and the
   outcome. Precommit loops back through an editable worktree; PR review stops
   at one readonly report. Copy comes from the workflow docs snapshot. */

import { ART_SCENE_MARKERS, ArtScene, Icon, Surface } from '@merlin/ui';
import { workflowSection } from './workflow-copy.ts';

type HarnessSide = {
  id: 'precommit' | 'pr';
  label: string;
  stance: string;
  agent: string;
  agentIcon: string;
  roleIcon: string;
  outcomeIcon: string;
  perspectiveLabel: string;
  perspective: readonly string[];
  roleLabel: string;
  role: readonly string[];
  outcomeLabel: string;
  outcome: string;
  loopLabel: string;
};

type HarnessCopy = {
  figureLabel: string;
  caption: string;
  shared: string;
  sides: readonly HarnessSide[];
};

const part = (name: string) => ({ [ART_SCENE_MARKERS.part]: name });

function FlowNode({
  name,
  icon,
  term,
  value,
}: {
  name: string;
  icon: string;
  term?: string;
  value: string;
}) {
  return (
    <Surface surface="well" className="harness-node" {...part(name)}>
      <span className="harness-node__icon" aria-hidden="true"><Icon name={icon} /></span>
      <span className="harness-node__copy">
        {term ? <span className="harness-node__term">{term}</span> : null}
        <span className="harness-node__value">{value}</span>
      </span>
    </Surface>
  );
}

function Fact({ icon, term, items }: { icon: string; term: string; items: readonly string[] }) {
  return (
    <div className="harness-fact">
      <dt className="harness-fact__term">
        <span className="harness-fact__icon"><Icon name={icon} /></span>
        {term}
      </dt>
      <dd className="harness-fact__value">
        <ul className="harness-list">
          {items.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </dd>
    </div>
  );
}

function Side({ side }: { side: HarnessSide }) {
  const loops = side.id === 'precommit';
  return (
    <Surface surface="plate" className="harness-side" data-side={side.id}>
      <div className="harness-side__head">
        <p className="harness-side__label">{side.label}</p>
        <span className="harness-side__stance">{side.stance}</span>
      </div>
      <div className="harness-flow">
        <FlowNode
          name={`${side.id}-agent`}
          icon={side.agentIcon}
          value={side.agent}
        />
        <span className="harness-flow__link" {...part(`${side.id}-link`)}>
          <span className="harness-flow__link-icon" aria-hidden="true">
            <Icon name={loops ? 'arrow-clockwise' : 'arrow-right'} />
          </span>
          <span className="harness-flow__link-label">{side.loopLabel}</span>
        </span>
        <FlowNode
          name={`${side.id}-outcome`}
          icon={side.outcomeIcon}
          term={side.outcomeLabel}
          value={side.outcome}
        />
      </div>
      <dl className="harness-facts">
        <Fact icon="magnifying-glass" term={side.perspectiveLabel} items={side.perspective} />
        <Fact icon={side.roleIcon} term={side.roleLabel} items={side.role} />
      </dl>
    </Surface>
  );
}

export function HarnessIllustration() {
  const copy = workflowSection('prReview', 'harness') as HarnessCopy;
  return (
    <ArtScene className="harness-art" label={copy.figureLabel} caption={copy.caption} framed={false}>
      <div className="harness-scene">
        <div className="harness-groups layout-grid layout-grid--2 layout-grid--shared-rows">
          {copy.sides.map((side) => <Side side={side} key={side.id} />)}
        </div>
        <Surface surface="plate" className="harness-shared" {...part('shared-contract')}>
          <span className="harness-shared__icon"><Icon name="shield-check" /></span>
          <p className="harness-shared__label">{copy.shared}</p>
        </Surface>
      </div>
    </ArtScene>
  );
}
