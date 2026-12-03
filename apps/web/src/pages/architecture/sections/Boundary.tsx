import { Card } from '@merlin/ui';
import { Icon } from '../../../components/Icon';
import { architecture } from '../../../data/architecture';
import { FlowSection } from '../components/FlowSection';

export function Boundary() {
  return (
    <FlowSection id="why" index="01 / 06" eyebrow="The boundary" title="Why the boundary exists" icon="shield-check">
      {/* Page voice, like every other section lead. It must state the split the
          blocks below assume, and repeat none of them. */}
      <p className="section-sub">
        The host asks for a model operation. The package performs it, and keeps every
        provider difference behind it. Without that split, five failures follow.
      </p>

      <div className="arch-gaps">
        {architecture.gaps.map((gap, index) => (
          <Card className="arch-gap" key={gap}>
            <Card.Index>{String(index + 1).padStart(2, '0')}</Card.Index>
            <p>{gap}</p>
          </Card>
        ))}
      </div>

      <Card className="arch-scope">
        <Card surface="well" className="arch-scope-col">
          <Card.Header icon={<Icon name="check-circle" />} title="The package owns" />
          <ul>
            {architecture.inScope.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Card>
        <Card surface="well" className="arch-scope-col">
          <Card.Header icon={<Icon name="hard-drive" />} title="The host keeps" />
          <ul>
            {architecture.outOfScope.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Card>
      </Card>

      <h3 className="arch-h3"><Icon name="lightning" />What success looks like</h3>
      <ul className="arch-checks">
        {architecture.success.map((item) => (
          <li className="surface-plate arch-check" key={item}>
            <Icon name="check" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </FlowSection>
  );
}
