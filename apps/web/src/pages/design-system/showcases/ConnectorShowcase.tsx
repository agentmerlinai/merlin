import { Connector } from '@merlin/ui';

export const connectorShowcase = {
  id: 'connector',
  title: 'Connector',
  description:
    'One open path and one arrowhead. The caller supplies the route in user units; the kit owns the stroke, the dash, and the tone.',
  render: () => (
    <svg className="ds-board" viewBox="0 0 720 160" role="img" aria-label="Three straight connectors and one elbow connector.">
      <Connector points={[[24, 40], [220, 40]]} />
      <Connector points={[[260, 40], [456, 40]]} arrow="both" tone="accent" />
      <Connector points={[[496, 40], [692, 40]]} arrow="none" dashed tone="muted" />
      <Connector points={[[24, 120], [160, 120], [160, 92], [220, 92]]} tone="accent" />
      <Connector points={[[260, 120], [396, 120], [396, 92], [456, 92]]} dashed />
    </svg>
  ),
};
