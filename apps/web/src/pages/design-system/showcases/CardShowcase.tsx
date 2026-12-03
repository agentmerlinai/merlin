import { Badge, Card } from '@merlin/ui';
import { Icon } from '../../../components/Icon';

export const cardShowcase = {
  id: 'card',
  title: 'Card',
  description:
    'One surface role and one layout. A panel holds wells and plates; the corner preset paints every layer.',
  render: () => (
    <div className="ds-row ds-row--cards">
      <Card className="ds-card-demo">
        <Card.Header
          icon={<Icon name="cube" />}
          eyebrow="Panel"
          title="Surface roles"
          titleAs="h3"
          actions={<Badge>panel</Badge>}
        />
        <p>A panel lifts off the page. A well recesses into it; a plate lifts again inside the well.</p>
        <Card surface="well">
          <Card.Header title="Well" titleAs="h4" titleSize="sm" />
          <p>Content that belongs to the panel but reads as one region.</p>
          <Card surface="plate"><p>A plate for one row or one node.</p></Card>
        </Card>
      </Card>
      <Card className="ds-card-demo">
        <Card.Index>01</Card.Index>
        <p>An index names a card in a set. It stays in the accent ink.</p>
      </Card>
    </div>
  ),
};
