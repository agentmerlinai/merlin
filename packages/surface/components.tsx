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
  Math,
  CTAGroup,
  DefinitionList,
  Diagram as L2Diagram,
  Disclosure,
  FeatureGroup,
  Grid,
  Header,
  Hero,
  Icon,
  InlineCode,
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
  Time,
  TokenRow,
  Wide,
} from '@merlin/ui';
import type { Block, Run, TimeProps } from '@merlin/ui';
import type { DiagramDrawing } from '@merlin/ui/diagram-contract';
import type { CodeBlockProps } from '@merlin/ui/code-block';
import type { BadgeSpec, Cta, SurfaceComponentProps, TimeSpec } from './catalog.ts';
import type { SurfaceComponents } from './renderer.tsx';
import { resolveDiagramDetails } from './diagram-details.ts';

/* The app supplies the two policies the catalog cannot know: how a site path
   becomes a URL and where a diagram id resolves. Everything else is the one
   L3 -> L2 binding. */
export type SurfaceBindings = {
  href?: (path: string) => string;
  diagram?: (id: string) => DiagramDrawing | undefined;
  /* Compiled-math lookup: the app binds the generate-time artifact here, so
     the converter stays in the node-only compiler and markup is pure data. */
  math?: (tex: string, display: boolean) => string | undefined;
  mount?: (island: string) => ReactNode;
  specimen?: (id: string) => ReactNode;
  codeBlock?: (props: CodeBlockProps) => ReactNode;
};

type Cell = SurfaceComponentProps['Table']['rows'][number][number];

type MathLookup = (tex: string, display: boolean) => string | undefined;

function cell(cell: Cell, href: (path: string) => string, math: MathLookup): ReactNode {
  if (typeof cell === 'string') return cell;
  if ('text' in cell) return cell.text;
  if ('code' in cell) return <InlineCode>{cell.code}</InlineCode>;
  if ('time' in cell) return <Time {...timePropsOf(cell.time)} />;
  if ('runs' in cell) return inlineRuns(cell.runs, href, math);
  if ('link' in cell) return <a href={href(cell.link.href)}>{cell.link.text}</a>;
  if ('status' in cell) return badge(cell.status);
  if ('badge' in cell) return badge(cell.badge);
  return (
    <span className="surface-token">
      <span className="surface-token-swatch" style={{ background: `var(${cell.token.swatch})` }} aria-hidden="true" />
      <InlineCode>{cell.token.code}</InlineCode>
    </span>
  );
}

const optional = <T,>(key: string, value: T | undefined): Record<string, T> =>
  value === undefined ? {} : { [key]: value };

/* Catalog TimeSpec is a closed discriminated union; L2 TimeProps is a flat
   optional bag. Narrow once so instant never receives unit/seconds keys. */
const timePropsOf = (spec: TimeSpec): TimeProps =>
  spec.kind === 'instant'
    ? { kind: spec.kind, iso: spec.iso, ...optional('variant', spec.variant) }
    : {
        kind: spec.kind,
        seconds: spec.seconds,
        ...optional('variant', spec.variant),
        ...optional('unit', spec.unit),
        ...optional('digits', spec.digits),
        ...optional('unitDisplay', spec.unitDisplay),
      };

/* Inline runs inside a feature body: the L2 body node is one <p>, so links
   and code render as inline elements, never block prose. */
type InlineRun = Extract<SurfaceComponentProps['Prose']['blocks'][number], { kind: 'p' }>['runs'][number];

const inlineRuns = (runs: readonly InlineRun[], href: (path: string) => string, math: MathLookup): ReactNode =>
  runs.map((run, index) => {
    if (typeof run === 'string') return run;
    if ('code' in run) return <InlineCode key={index}>{run.code}</InlineCode>;
    if ('math' in run) return inlineMath(run.math, math, index);
    if ('time' in run) return <Time key={index} {...timePropsOf(run.time)} />;
    return <a key={index} href={href(run.link.href)}>{run.link.text}</a>;
  });

/* One inline-math node: compiled-markup lookup or a loud miss, shared by
   run lists that render directly and block runs bound for the ui grammar. */
const inlineMath = (tex: string, math: MathLookup, key?: string | number): ReactNode => {
  const markup = math(tex, false);
  if (!markup) throw new Error(`surface: no compiled math for "${tex.slice(0, 60)}" (run npm run generate)`);
  return <Math key={key} markup={markup} display={false} />;
};

/* The catalog's text-or-runs fields bind once here: plain strings pass
   through, run arrays render inline. Every prose-bearing field uses it. */
const inlineText = (value: string | readonly InlineRun[], href: (path: string) => string, math: MathLookup): ReactNode =>
  typeof value === 'string' ? value : inlineRuns(value, href, math);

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
  const math = (tex: string, display: boolean) => bindings.math?.(tex, display);
  const specimen = (id: string) => bindings.specimen?.(id);
  const codeBlock = bindings.codeBlock;

  /* ui Prose owns a closed run grammar whose math and time runs carry rendered
     nodes, not TeX or specs. Bind them here at the L3 -> L2 seam; text, code,
     and links pass through. */
  const bindRun = (run: InlineRun): Run => {
    if (typeof run === 'string' || 'code' in run || 'link' in run) return run;
    if ('time' in run) return { time: <Time {...timePropsOf(run.time)} /> };
    return { math: inlineMath(run.math, math) };
  };
  const bindBlocks = (blocks: SurfaceComponentProps['Prose']['blocks']): Block[] =>
    blocks.map((block) => {
      if (block.kind === 'p' || block.kind === 'quote') return { ...block, runs: block.runs.map(bindRun) };
      if (block.kind === 'h3') return block;
      return { ...block, items: block.items.map((item) => item.map(bindRun)) };
    });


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
    PageHeader: ({ props, children, slots }) => (
      <PageHeader
        {...optional('id', props.id)}
        {...optional('level', props.level)}
        {...optional('eyebrow', props.eyebrow)}
        title={props.title}
        {...optional('lead', props.lead)}
        {...optional('measure', props.measure)}
        {...optional('spacing', props.spacing)}
        aside={slots?.['aside'] ?? null}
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
    Header: ({ props }) => (
      <Header
        level={props.level}
        {...optional('eyebrow', props.eyebrow)}
        {...(props.icon === undefined ? {} : { icon: <Icon name={props.icon} /> })}
        title={props.title}
        {...optional('lead', props.lead)}
        {...optional('measure', props.measure)}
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
          body: inlineText(item.body, href, math),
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
        columns={props.columns.map((column) => (typeof column === 'string' ? column : { label: column.label, ...optional('align', column.align) }))}
        rows={props.rows.map((row) => row.map((value) => cell(value, href, math)))}
        {...optional('size', props.size)}
        {...optional('surface', props.surface)}
        {...optional('hook', hook)}
      />
    ),
    Prose: ({ props }) => <Prose blocks={bindBlocks(props.blocks)} {...optional('variant', props.variant)} {...optional('measure', props.measure)} />,
    Callout: ({ props }) => (
      <Callout
        blocks={bindBlocks(props.blocks)}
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
    Math: ({ props }) => {
      const display = props.display !== false;
      const markup = math(props.tex, display);
      if (!markup) throw new Error(`surface: no compiled math for "${props.tex.slice(0, 60)}" (run npm run generate)`);
      return <Math markup={markup} display={display} {...optional('label', props.label)} />;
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
                <Prose variant="note" blocks={bindBlocks(entry.blocks)} />
                {entry.fields === undefined || entry.fields.length === 0 ? null : (
                  <DefinitionList
                    variant="field"
                    items={entry.fields.map((item) => ({
                      term: inlineText(item.term, href, math),
                      detail: inlineText(item.detail, href, math),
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
        items={props.items.map((item) => inlineText(item, href, math))}
        {...optional('start', props.start)}
        {...optional('mark', props.mark)}
        {...optional('measure', props.measure)}
      />
    ),
    DefinitionList: ({ props, hook }) => (
      <DefinitionList
        {...optional('label', props.label)}
        items={props.items.map((item) => ({
          term: inlineText(item.term, href, math),
          detail: inlineText(item.detail, href, math),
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
