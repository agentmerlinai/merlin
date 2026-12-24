import { Icon, Inspector, Prose } from '@merlin/ui';

export const inspectorShowcase = {
  id: 'inspector',
  title: 'Inspector',
  description:
    'The annotation side of a diagram. The panel paints no card of its own: the shared diagram frame owns the surface and seam, and a compact identity row repeats the node icon, role hue, and channel at annotation scale. Body copy uses the note voice; a note band wraps the same voice when the drawing stacks.',
  render: () => (
    <div className="ds-stack">
      <Inspector
        title="Select gates"
        meta="Setup · once"
        role="classifier"
        channel="dotted"
        icon={<Icon name="shield-check" />}
      >
        <Prose
          variant="note"
          blocks={[{ kind: 'p', runs: ['A bounded classifier call selects the gate disciplines from the intent.'] }]}
        />
      </Inspector>
      <Inspector variant="note">
        <Prose
          variant="note"
          blocks={[
            { kind: 'h3', text: 'Design owns the contract.' },
            { kind: 'p', runs: ['The team reviews the presentation before execution.'] },
          ]}
        />
      </Inspector>
    </div>
  ),
};
