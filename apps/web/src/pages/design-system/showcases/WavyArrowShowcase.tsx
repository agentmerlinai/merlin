import { WavyArrow } from '@merlin/ui';

export const wavyArrowShowcase = {
  id: 'wavy-arrow',
  title: 'WavyArrow',
  description:
    'One flexible transfer path. The wavy channel means one source adapts into several outcomes along a non-prescribed route; the kit owns the wave, stroke, arrowhead, and tone.',
  render: () => (
    <svg className="ds-board" viewBox="0 0 720 160" role="img" aria-label="Three wavy arrows: a default flexible transfer, an accent two-way transfer, and a muted transfer.">
      <WavyArrow points={[[24, 44], [220, 44]]} />
      <WavyArrow points={[[260, 80], [456, 80]]} tone="accent" arrow="both" />
      <WavyArrow points={[[496, 116], [692, 116]]} tone="muted" />
    </svg>
  ),
};
