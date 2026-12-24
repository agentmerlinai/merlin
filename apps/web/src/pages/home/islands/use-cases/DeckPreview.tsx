import { useState } from 'react';
import { Badge, Button, Icon, Surface } from '@merlin/ui';
import { DeckChart, type DeckChartKind } from './DeckCharts';

const SLIDES = [
  { kicker: 'Lorem ipsum', title: 'Dolor sit amet consectetur.', chart: 'line' },
  { kicker: 'Lorem ipsum', title: 'Adipiscing elit sed do.', chart: 'bar' },
  { kicker: 'Lorem ipsum', title: 'Eiusmod tempor incididunt.', chart: 'pie' },
] as const satisfies ReadonlyArray<{ kicker: string; title: string; chart: DeckChartKind }>;

function Slide({ slide, active }: { slide: (typeof SLIDES)[number]; active: boolean }) {
  return (
    <div className="home-deck__panel" aria-hidden={active ? undefined : true}>
      <div className="home-deck__claim">
        <p className="home-deck__kicker">{slide.kicker}</p>
        <p className="home-deck__title">{slide.title}</p>
      </div>
      <DeckChart kind={slide.chart} />
    </div>
  );
}

export function DeckPreview() {
  const [index, setIndex] = useState(0);
  const move = (step: number) => {
    setIndex((current) => (current + step + SLIDES.length) % SLIDES.length);
  };

  return (
    <div className="home-deck">
      <div className="home-deck__progress" aria-hidden="true">
        {SLIDES.map((item, step) => (
          <span key={item.chart} className={step === index ? 'home-deck__dot home-deck__dot--active' : 'home-deck__dot'} />
        ))}
      </div>
      <Surface surface="plate" className="home-deck__slide" aria-live="polite" aria-atomic="true">
        {SLIDES.map((item, step) => <Slide key={item.chart} slide={item} active={step === index} />)}
      </Surface>
      <div className="home-deck__controls">
        <Button type="button" variant="outline" size="sm" aria-label="Previous slide" onClick={() => { move(-1); }}>
          <Icon name="arrow-left" />
        </Button>
        <Badge variant="plate">{index + 1} / {SLIDES.length}</Badge>
        <Button type="button" variant="outline" size="sm" aria-label="Next slide" onClick={() => { move(1); }}>
          <Icon name="arrow-right" />
        </Button>
      </div>
    </div>
  );
}
