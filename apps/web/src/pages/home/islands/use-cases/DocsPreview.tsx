import { useState } from 'react';
import { CodeBlock, Diagram, Icon, Surface } from '@merlin/ui';
import homeDocsBand from '../../../../diagrams/generated/home-docs-band';
import homeDocsShapes from '../../../../diagrams/generated/home-docs-shapes';
import { DOCS_CODE } from './docs-code';

const MOTIF_DIAGRAMS = {
  'home-docs-shapes': homeDocsShapes,
  'home-docs-band': homeDocsBand,
} as const;

const PAGES = [
  {
    id: 'ipsum-dolor',
    label: 'Ipsum dolor',
    title: 'Lorem ipsum',
    copy: 'Dolor sit amet, consectetur.',
    section: 'Consectetur adipiscing',
    motif: { kind: 'code', sample: DOCS_CODE.alpha },
    lines: [
      'Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
      'Ut enim ad minim veniam, quis nostrud exercitation.',
    ],
  },
  {
    id: 'sit-amet',
    label: 'Sit amet',
    nested: true,
    title: 'Dolor sit amet',
    copy: 'Sed do eiusmod tempor sit.',
    section: 'Ut enim ad minim',
    motif: { kind: 'diagram', diagram: 'home-docs-shapes' },
    lines: [
      'Veniam quis nostrud exercitation ullamco laboris nisi ut.',
      'Aliquip ex ea commodo consequat duis aute irure.',
    ],
  },
  {
    id: 'consectetur',
    label: 'Consectetur',
    title: 'Adipiscing elit',
    copy: 'Duis aute irure dolor elit.',
    section: 'Velit esse cillum',
    motif: { kind: 'code', sample: DOCS_CODE.beta },
    lines: [
      'Dolore eu fugiat nulla pariatur excepteur sint occaecat.',
      'Excepteur sint occaecat cupidatat non proident sunt.',
    ],
  },
  {
    id: 'adipiscing',
    label: 'Adipiscing',
    title: 'Eiusmod tempor',
    copy: 'Unde omnis iste natus sit.',
    section: 'Laudantium totam',
    motif: { kind: 'diagram', diagram: 'home-docs-band' },
    lines: [
      'Laudantium totam rem aperiam eaque ipsa quae ab illo.',
      'Inventore veritatis et quasi architecto beatae vitae.',
    ],
  },
] as const;

/* A real docs shell: a home brand, an inert search glyph, a clickable TOC, and
   stacked article pages, each with its own abstract motif: two compiled
   diagrams and two tokenized code blocks. All pages share one grid cell, so
   the sheet always reserves the tallest page and switching never re-lays out.
   Inactive pages stay hidden; the motif and the search glyph stay inert, so
   neither enters the keyboard order. */
export function DocsPreview() {
  const [activeId, setActiveId] = useState<string>(PAGES[0].id);

  return (
    <div className="home-docs">
      <Surface surface="plate" className="home-docs__sheet">
        <div className="home-docs__bar">
          <span className="home-docs__brand">
            <Icon name="house" />
            Lorem
          </span>
          <span className="home-docs__search" aria-hidden="true">
            <Icon name="magnifying-glass" />
          </span>
        </div>
        <div className="home-docs__body">
          <nav className="home-docs__nav" aria-label="Docs table of contents">
            {PAGES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={[
                  'home-docs__nav-item',
                  'nested' in item ? 'home-docs__nav-item--nested' : null,
                ].filter(Boolean).join(' ')}
                aria-current={item.id === activeId ? 'page' : undefined}
                onClick={() => { setActiveId(item.id); }}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <div className="home-docs__pages">
            {PAGES.map((page) => {
              const active = page.id === activeId;
              return (
                <div
                  key={page.id}
                  className="home-docs__page"
                  aria-hidden={active ? undefined : true}
                >
                  <div className="home-docs__lead">
                    <div className="home-docs__prose">
                      <p className="home-docs__crumb">
                        <span>Lorem</span>
                        <span className="home-docs__crumb-sep" aria-hidden="true">/</span>
                        <span>{page.label}</span>
                      </p>
                      <p className="home-docs__title">{page.title}</p>
                      <p className="home-docs__copy">{page.copy}</p>
                    </div>
                    <div className="home-docs__figure" data-docs-motif={page.id} inert>
                      {page.motif.kind === 'code'
                        ? (
                          <CodeBlock
                            presentation="abstract"
                            lineNumbers
                            source={page.motif.sample.source}
                            language={page.motif.sample.language}
                            tokens={page.motif.sample.tokens}
                          />
                        )
                        : <Diagram diagram={MOTIF_DIAGRAMS[page.motif.diagram]} presentation="abstract" />}
                    </div>
                  </div>
                  <div className="home-docs__more">
                    <p className="home-docs__section">{page.section}</p>
                    {page.lines.map((line) => <p key={line} className="home-docs__line">{line}</p>)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Surface>
    </div>
  );
}
