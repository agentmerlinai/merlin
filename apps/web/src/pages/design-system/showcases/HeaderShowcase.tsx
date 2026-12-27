import { Badge, Header, Icon } from '@merlin/ui';

export const headerShowcase = {
  id: 'header',
  title: 'Header',
  description:
    'One heading, one lead, and one optional action. The level is the outline, not a size knob: a brand that retunes the scale moves the outline with it.',
  render: () => (
    <div className="ds-stack">
      <Header
        level={1}
        icon={<Icon name="notebook" />}
        eyebrow="Display"
        title="A page is a typed surface."
        lead="The heading names the subject; the lead states why it matters."
      />
      <Header
        level={2}
        icon={<Icon name="notebook" />}
        eyebrow="Review gate"
        title="Each entry carries its own history."
        lead="The heading names the subject; the lead states why it matters. The action belongs on the same line as the title."
        action={<Badge variant="accent" dot>static</Badge>}
      />
      <Header
        level={3}
        icon={<Icon name="notebook" />}
        eyebrow="Ledger schema"
        title="One operation leaves one record."
        lead="A group title keeps its icon on the first text line."
      />
    </div>
  ),
};
