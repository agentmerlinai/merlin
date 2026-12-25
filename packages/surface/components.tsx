import type { ReactNode } from 'react';
import {
  AgentCard,
  ArtScene,
  Badge,
  Bento,
  BentoCell,
  Button,
  Callout,
  Card,
  Cluster,
  CodeBlock,
  CTAGroup,
  DefinitionList,
  Diagram as L2Diagram,
  Disclosure,
  FeatureGroup,
  Grid,
  Header,
  Hero,
  Icon,
  Inspector as L2Inspector,
  NumberedList,
  PageFrame,
  PageHeader,
  Prose,
  RailItem,
  RailList,
  Section,
  Split,
  Stack,
  Story,
  Surface,
  Table,
  TokenRow,
  Wide,
} from '@merlin/ui';
import type { DiagramDrawing } from '@merlin/ui/diagram-contract';
import type { CodeBlockProps } from '@merlin/ui/code-block';
import type { BadgeSpec, Cta, SurfaceComponentProps } from './catalog.ts';
import type { SurfaceComponents } from './renderer.tsx';
import { resolveDiagramDetails } from './diagram-details.ts';

/* The app supplies the two policies the catalog cannot know: how a site path
   becomes a URL and where a diagram id resolves. Everything else is the one
   L3 -> L2 binding. */
export type SurfaceBindings = {
  href?: (path: string) => string;
  diagram?: (id: string) => DiagramDrawing | undefined;
  mount?: (island: string) => ReactNode;
  specimen?: (id: string) => ReactNode;
  brand?: (pack: string) => BrandView | undefined;
  codeBlock?: (props: CodeBlockProps) => ReactNode;
};

/* A brand view is resolved by the app: the package owns the card layout, and
   the registry owns the engine output and the pack's visual sample. */
export type BrandView = {
  id: string;
  label: string;
  preset: string;
  declared: readonly string[];
  axisCount: number;
  light: Readonly<Record<string, string>>;
  dark: Readonly<Record<string, string>>;
  strip: ReactNode;
  specimen: ReactNode;
};

type Cell = SurfaceComponentProps['Table']['rows'][number][number];

function cell(cell: Cell, href: (path: string) => string): ReactNode {
  if (typeof cell === 'string') return cell;
  if ('text' in cell) return cell.text;
  if ('code' in cell) return <code>{cell.code}</code>;
  if ('link' in cell) return <a href={href(cell.link.href)}>{cell.link.text}</a>;
  if ('status' in cell) return badge(cell.status);
  if ('badge' in cell) return badge(cell.badge);
  return (
    <span className="surface-token">
      <span className="surface-token-swatch" style={{ background: `var(${cell.token.swatch})` }} aria-hidden="true" />
      <code>{cell.token.code}</code>
    </span>
  );
}

const optional = <T,>(key: string, value: T | undefined): Record<string, T> =>
  value === undefined ? {} : { [key]: value };

/* Inline runs inside a feature body: the L2 body node is one <p>, so links
   and code render as inline elements, never block prose. */
type InlineRun = Extract<SurfaceComponentProps['Prose']['blocks'][number], { kind: 'p' }>['runs'][number];

const inlineRuns = (runs: readonly InlineRun[], href: (path: string) => string): ReactNode =>
  runs.map((run, index) =>
    typeof run === 'string' ? run : 'code' in run ? <code key={index}>{run.code}</code> : <a key={index} href={href(run.link.href)}>{run.link.text}</a>,
  );

/* One badge binding for the standalone component and every nested badge: the
   catalog names a glyph, the component owns the slot. */
/* A catalog CTA names its icon; the L2 action owns the node and its size. */
const cta = ({ icon, href: path, ...rest }: Cta, href: (path: string) => string) => ({
  ...rest,
  href: href(path),
  ...(icon ? { icon: <Icon name={icon} /> } : {}),
});

const badge = ({ label, ...props }: BadgeSpec) => (
  <Badge
    {...optional('variant', props.variant)}
    {...optional('dot', props.dot)}
    {...(props.icon ? { icon: <Icon name={props.icon} /> } : {})}
  >
    {label}
  </Badge>
);

export function createSurfaceComponents(bindings: SurfaceBindings = {}): SurfaceComponents {
  const href = bindings.href ?? ((path: string) => path);
  const mount = bindings.mount ?? ((island: string) => <div data-island={island} />);
  const diagram = (id: string) => bindings.diagram?.(id);
  const specimen = (id: string) => bindings.specimen?.(id);
  const brand = (pack: string) => bindings.brand?.(pack);
  const codeBlock = bindings.codeBlock;


  const result: SurfaceComponents = {
    PageFrame: ({ children }) => <PageFrame>{children ?? null}</PageFrame>,
    Hero: ({ props, slots }) => (
      <Hero
        {...optional('id', props.id)}
        {...optional('emphasis', props.emphasis)}
        copy={slots?.['copy'] ?? null}
        visual={slots?.['visual'] ?? null}
      />
    ),
    Section: ({ props, children, slots }) => (
      <Section
        {...optional('id', props.id)}
        {...optional('layout', props.layout)}
        header={slots?.['header'] ?? null}
      >
        {children ?? null}
      </Section>
    ),
    PageHeader: ({ props, children }) => (
      <PageHeader
        {...optional('id', props.id)}
        {...optional('level', props.level)}
        {...optional('eyebrow', props.eyebrow)}
        title={props.title}
        {...optional('lead', props.lead)}
        {...optional('spacing', props.spacing)}
      >
        {children ?? null}
      </PageHeader>
    ),
    Wide: ({ children }) => <Wide>{children ?? null}</Wide>,
    Split: ({ children }) => <Split>{children ?? null}</Split>,
    Stack: ({ children }) => <Stack>{children ?? null}</Stack>,
    Cluster: ({ props, children }) => <Cluster {...optional('gap', props.gap)}>{children ?? null}</Cluster>,
    Grid: ({ props, children }) => (
      <Grid {...optional('id', props.id)} {...optional('columns', props.columns)}>
        {children ?? null}
      </Grid>
    ),
    Bento: ({ props, children }) => (
      <Bento {...optional('id', props.id)} label={props.label}>{children ?? null}</Bento>
    ),
    BentoCell: ({ props, children }) => (
      <BentoCell {...optional('size', props.size)} {...optional('tall', props.tall)}>{children ?? null}</BentoCell>
    ),
    Story: ({ props, slots }) => (
      <Story
        {...optional('id', props.id)}
        label={props.label}
        visual={slots?.['visual'] ?? null}
        steps={slots?.['steps'] ?? null}
      />
    ),
    DocBlock: ({ props, children }) => (
      <section
        className={`surface-doc-block ${props.variant === 'component' ? 'ds-component-block' : 'ds-block'}`}
        id={props.id}
      >
        <h2>{props.title}</h2>
        {children ?? null}
      </section>
    ),
    Specimen: ({ props }) => {
      const node = specimen(props.id);
      if (node === undefined) throw new Error(`surface: no specimen "${props.id}"`);
      return props.frame === 'bare'
        ? <>{node}</>
        : <div className="surface-specimen ds-demo" data-specimen={props.id}>{node}</div>;
    },
    BrandGrid: ({ props, children }) => <div className="brand-grid" {...optional('id', props.id)}>{children ?? null}</div>,
    BrandCard: ({ props }) => {
      const view = brand(props.pack);
      if (!view) throw new Error(`surface: no brand pack "${props.pack}"`);
      const axes = view.declared.length === 0
        ? `computed default · ${String(view.axisCount)} axes inherited`
        : `${String(view.declared.length)}/${String(view.axisCount)} axes`;
      return (
        <article className="brand-card" data-brand={view.id}>
          <header className="brand-head">
            <h2>{view.label}</h2>
            <p className="brand-meta"><code>{view.id}</code> · {axes} · {view.preset}</p>
          </header>
          <div className="brand-scope" style={view.light}>{view.strip}{view.specimen}</div>
          <div className="brand-scope brand-scope--dark" style={view.dark}>{view.strip}{view.specimen}</div>
          <ul className="brand-axes">
            {view.declared.map((axis) => <li key={axis}>{axis}</li>)}
          </ul>
        </article>
      );
    },
    Header: ({ props }) => (
      <Header
        level={props.level}
        {...optional('eyebrow', props.eyebrow)}
        {...(props.icon === undefined ? {} : { icon: <Icon name={props.icon} /> })}
        title={props.title}
        {...optional('lead', props.lead)}
      />
    ),
    Badge: ({ props }) => badge(props),
    Surface: ({ props, children }) => (
      <Surface {...optional('surface', props.surface)}>{children ?? null}</Surface>
    ),
    CTAGroup: ({ props }) => (
      <CTAGroup
        primary={cta(props.primary, href)}
        {...(props.secondary ? { secondary: cta(props.secondary, href) } : {})}
        {...optional('align', props.align)}
      />
    ),
    ButtonLink: ({ props }) => (
      <Button asChild variant={props.variant ?? 'action'}>
        <a href={href(props.href)}>{props.label}</a>
      </Button>
    ),
    FeatureGroup: ({ props }) => (
      <FeatureGroup
        label={props.label}
        items={props.items.map((item) => ({
          title: item.title,
          body: typeof item.body === 'string' ? item.body : inlineRuns(item.body, href),
          ...(item.icon ? { icon: <Icon name={item.icon} /> } : {}),
        }))}
        {...optional('columns', props.columns)}
        {...optional('presentation', props.presentation)}
      />
    ),
    TokenRow: ({ props }) => <TokenRow label={props.label} items={props.items} />,
    Table: ({ props, hook }) => (
      <Table
        label={props.label}
        columns={props.columns}
        rows={props.rows.map((row) => row.map((value) => cell(value, href)))}
        {...optional('size', props.size)}
        {...optional('surface', props.surface)}
        {...optional('hook', hook)}
      />
    ),
    Prose: ({ props }) => <Prose blocks={props.blocks} {...optional('variant', props.variant)} />,
    Callout: ({ props }) => (
      <Callout
        blocks={props.blocks}
        {...optional('variant', props.variant)}
        {...optional('title', props.title)}
      />
    ),
    CodeBlock: ({ props }) => {
      const codeProps = {
        source: props.code,
        language: props.language,
        ...optional('title', props.title),
        ...optional('lineNumbers', props.lineNumbers),
        ...optional('wrap', props.wrap),
        ...optional('surface', props.surface),
      };
      return codeBlock ? codeBlock(codeProps) : <CodeBlock {...codeProps} />;
    },
    ArtScene: ({ props, children }) => (
      <ArtScene
        label={props.label}
        {...optional('caption', props.caption)}
        {...optional('align', props.align)}
        {...optional('fit', props.fit)}
        {...optional('framed', props.framed)}
      >
        {children ?? null}
      </ArtScene>
    ),
    Diagram: ({ props, slots, hook }) => {
      const drawing = diagram(props.id);
      if (!drawing) throw new Error(`surface: no compiled diagram "${props.id}"`);
      if (props.details !== undefined && slots?.['inspector'] !== undefined) {
        throw new Error(`surface: diagram "${props.id}" cannot combine details and a manual inspector`);
      }
      if (props.details !== undefined && props.inspectorAlign === 'bands') {
        throw new Error(`surface: diagram "${props.id}" cannot align detail panels to bands`);
      }
      const resolved = props.details === undefined
        ? undefined
        : resolveDiagramDetails(drawing, props.details, hook);
      const inspector = resolved === undefined
        ? slots?.['inspector']
        : (
          <div data-detail-set>
            {resolved.entries.map((entry) => (
              <L2Inspector
                key={entry.key}
                id={entry.id}
                variant="panel"
                title={entry.identity.title}
                {...(entry.identity.meta === undefined ? {} : { meta: entry.identity.meta })}
                {...(entry.identity.icon === undefined ? {} : { icon: <Icon name={entry.identity.icon} /> })}
                role={entry.identity.role}
                channel={entry.identity.channel}
                {...{ 'data-detail-panel': '' }}
                {...{ 'data-detail-node': entry.nodes[0] }}
              >
                <Prose variant="note" blocks={entry.blocks} />
                {entry.fields === undefined || entry.fields.length === 0 ? null : (
                  <DefinitionList
                    variant="field"
                    items={entry.fields.map((item) => ({
                      term: item.term,
                      detail: item.detail,
                      ...(item.icon ? { icon: <Icon name={item.icon} /> } : {}),
                    }))}
                  />
                )}
              </L2Inspector>
            ))}
            <p data-detail-empty>Select a tile to read its detail.</p>
            {mount('detail-set')}
          </div>
        );
      return (
        <L2Diagram
          diagram={resolved?.drawing ?? drawing}
          {...optional('presentation', props.presentation)}
          {...optional('caption', props.caption)}
          {...optional('inspectorAlign', props.inspectorAlign)}
          footer={slots?.['footer']}
          inspector={inspector}
          focusEnhancer={props.presentation === 'abstract' ? undefined : mount('diagram-focus')}
        />
      );
    },
    AgentRun: ({ props }) => (
      <AgentCard>
        <AgentCard.Header
          title={props.title}
          status={badge(props.status)}
        />
        <AgentCard.Body>
          <AgentCard.Note>{props.note}</AgentCard.Note>
          <AgentCard.Steps>
            {props.steps.map((step) => (
              <AgentCard.Step key={step.label} status={step.status} {...optional('meta', step.meta)}>
                {step.label}
              </AgentCard.Step>
            ))}
          </AgentCard.Steps>
        </AgentCard.Body>
      </AgentCard>
    ),
    Card: ({ props, children }) => (
      <Card {...optional('id', props.id)} {...optional('surface', props.surface)}>
        <Card.Header
          title={props.title}
          {...optional('eyebrow', props.eyebrow)}
          {...optional('titleSize', props.titleSize)}
          {...optional('titleAs', props.titleAs)}
        />
        {children ?? null}
      </Card>
    ),
    CardLink: ({ props }) => (
      <a className="surface-card-link" {...optional('id', props.id)} href={href(props.href)}>
        <Card {...optional('surface', props.surface)}>
          <Card.Header
            title={props.title}
            {...optional('eyebrow', props.eyebrow)}
            icon={props.icon ? <Icon name={props.icon} /> : undefined}
          />
          {props.note ? <p>{props.note}</p> : null}
        </Card>
      </a>
    ),
    LinkList: ({ props }) => (
      <DefinitionList
        label={props.label}
        items={props.links.map((link) => ({
          term: <a href={href(link.href)}>{link.label}</a>,
          detail: link.note ?? null,
        }))}
      />
    ),
    NumberedList: ({ props }) => (
      <NumberedList
        label={props.label}
        items={props.items}
        {...optional('start', props.start)}
        {...optional('mark', props.mark)}
      />
    ),
    DefinitionList: ({ props, hook }) => (
      <DefinitionList
        {...optional('label', props.label)}
        items={props.items.map((item) => ({
          term: item.term,
          detail: item.detail,
          ...(item.icon ? { icon: <Icon name={item.icon} /> } : {}),
        }))}
        {...optional('variant', props.variant)}
        {...optional('rule', props.rule)}
        {...optional('hook', hook)}
      />
    ),
    Disclosure: ({ props, children }) => (
      <Disclosure
        label={props.label}
        {...optional('meta', props.meta)}
        {...optional('defaultOpen', props.defaultOpen)}
      >
        {children ?? null}
      </Disclosure>
    ),
    RailList: ({ props }) => (
      <RailList label={props.label} {...optional('size', props.size)}>
        {props.items.map((item, index) => (
          <RailItem key={item.title} index={index + 1}>
            <strong>{item.title}</strong>{item.body ? ` ${item.body}` : null}
          </RailItem>
        ))}
      </RailList>
    ),
    Inspector: ({ props, children }) => (
      <L2Inspector
        {...optional('variant', props.variant)}
        {...optional('title', props.title)}
        {...optional('meta', props.meta)}
        {...(props.icon === undefined ? {} : { icon: <Icon name={props.icon} /> })}
        {...optional('role', props.role)}
        {...optional('channel', props.channel)}
      >
        {children ?? null}
      </L2Inspector>
    ),
    Mount: ({ props }) => <>{mount(props.island)}</>,
  };
  return result;
}
