import { Surface } from '@merlin/ui';

export const surfaceShowcase = {
  id: 'surface',
  title: 'Surface',
  description:
    'One role owns the perimeter. Content sits on it; a child that shares the edge declares none and paints nothing.',
  render: () => (
    <div className="ds-row ds-row--cards">
      <Surface surface="panel" className="ds-card-demo ds-surface-demo">
        <strong>panel</strong>
        <p>Lifts off the page. The corner preset and the theme paint it; this component names the role.</p>
      </Surface>
      <Surface surface="well" className="ds-card-demo ds-surface-demo">
        <strong>well</strong>
        <p>Recesses into its parent. A child that reaches the edge keeps the well&apos;s border and adds none.</p>
      </Surface>
      <Surface surface="plate" className="ds-card-demo ds-surface-demo">
        <strong>plate</strong>
        <p>Lifts again inside a panel or a well. One box, one perimeter.</p>
      </Surface>
      <Surface surface="none" className="ds-card-demo ds-surface-demo">
        <strong>none</strong>
        <p>The edge-sharing declaration: the parent owns the perimeter, so this box paints nothing.</p>
      </Surface>
    </div>
  ),
};
