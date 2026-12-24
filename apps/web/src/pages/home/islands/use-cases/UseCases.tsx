import type { ReactNode } from 'react';
import { Badge, Button, Icon, Surface } from '@merlin/ui';
import { siteHref } from '../../../../data/site';
import { UseCaseBackdrop } from './art';
import { DeckPreview } from './DeckPreview';
import { DocsPreview } from './DocsPreview';
import { PrototypePreview } from './PrototypePreview';

type UseCase = {
  id: 'docs' | 'deck' | 'prototype';
  beat: string;
  label: string;
  icon: string;
  note: string;
  preview: ReactNode;
  footer: ReactNode;
};

const liveDocs = (
  <Button asChild variant="ghost" size="sm">
    <a href={siteHref('/docs/')}>Open the live docs →</a>
  </Button>
);

const USE_CASES: readonly UseCase[] = [
  {
    id: 'docs',
    beat: '01',
    label: 'Documentation site',
    icon: 'file-text',
    note: 'Skip the Markdown-only handoff and build a documentation site your readers can use.',
    preview: <DocsPreview />,
    footer: liveDocs,
  },
  {
    id: 'deck',
    beat: '02',
    label: 'Presentation',
    icon: 'monitor',
    note: 'Move beyond a rigid PowerPoint deck with a presentation that adapts to phones and larger screens.',
    preview: <DeckPreview />,
    footer: <span className="home-example__hint">Live example · use the slide controls</span>,
  },
  {
    id: 'prototype',
    beat: '03',
    label: 'UI/UX prototype',
    icon: 'cursor',
    note: 'Go beyond a static Figma mockup with a prototype people can try before you commit to building it.',
    preview: <PrototypePreview />,
    footer: <span className="home-example__hint">Live example · open an item, change it, then go back</span>,
  },
];

function UseCaseCard({ item }: { item: UseCase }) {
  return (
    <Surface asChild surface="panel" className={`home-example home-example--${item.id}`}>
      <article data-example={item.id}>
        <UseCaseBackdrop kind={item.id} />
        <div className="home-example__head">
          <div className="home-example__title">
            <span className="home-example__beat" aria-hidden="true">{item.beat}</span>
            <Badge variant="plate" icon={<Icon name={item.icon} />}>{item.label}</Badge>
          </div>
          <p className="home-example__note">{item.note}</p>
        </div>
        <div className="home-example__stage">{item.preview}</div>
        <div className="home-example__foot">{item.footer}</div>
      </article>
    </Surface>
  );
}

export function UseCases() {
  return (
    <div className="layout-grid layout-grid--auto home-usecases">
      {USE_CASES.map((item) => <UseCaseCard key={item.id} item={item} />)}
    </div>
  );
}
