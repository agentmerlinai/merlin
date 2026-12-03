import { Card, RailItem, RailList } from '@merlin/ui';
import { architecture } from '../../../data/architecture';
import { FlowSection } from '../components/FlowSection';

export function Pipeline() {
  return (
    <FlowSection
      id="flow"
      index="03 / 06"
      eyebrow="Runtime"
      title="One path for every call"
      icon="git-branch"
    >
      <p className="section-sub">
        Every kind crosses the same {architecture.runtimeFlow.length} stages. Only the
        adapter call and the normalizer differ.
      </p>

      <RailList className="arch-flow" label="Runtime flow">
        {architecture.runtimeFlow.map((step, index) => (
          <RailItem index={index + 1} key={step}>{step}</RailItem>
        ))}
      </RailList>

      <Card surface="well" className="arch-note">
        <p>
          The shared stages own auth, cache, price, retry, validation, and events. An
          adapter receives one canonical request and returns one raw result; the
          normalizer gives every kind the same envelope.
        </p>
      </Card>
    </FlowSection>
  );
}
