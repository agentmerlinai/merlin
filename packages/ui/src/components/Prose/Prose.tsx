import { Fragment, type ReactNode } from 'react';
import { InlineCode } from '../InlineCode/InlineCode';
import styles from './Prose.module.css';
import { measureAttrs, type MeasureRole } from '../../measure';

/* Inline runs and blocks are a closed grammar, not HTML. The agent writes the
   same shape it writes everywhere else: data, never markup. A run is text, an
   inline code literal, a link with its own text, or a rendered time or math
   node the binding composed — prose never formats times or TeX itself. */
export type Run = string | { code: string } | { link: { href: string; text: string } } | { time: ReactNode } | { math: ReactNode };

export type Block =
  | { kind: 'p'; runs: Run[] }
  | { kind: 'h3'; text: string }
  | { kind: 'ul' | 'ol'; items: Run[][] }
  | { kind: 'quote'; runs: Run[] };

export type ProseProps = {
  blocks: Block[];
  /* `note` is the dense reference voice for a narrow rail or a table aside;
     `prose` is the document's reading voice. */
  variant?: 'prose' | 'note';
  className?: string;
  /* Opt into the reading cap only where the surface owns a measured column. */
  measure?: MeasureRole;
};

function Runs({ runs }: { runs: Run[] }) {
  return (
    <>
      {runs.map((run, index) => {
        if (typeof run === 'string') return run;
        if ('code' in run) return <InlineCode key={index}>{run.code}</InlineCode>;
        if ('math' in run) return <Fragment key={index}>{run.math}</Fragment>;
        if ('time' in run) return <Fragment key={index}>{run.time}</Fragment>;
        return (
          <a className={styles['link']} href={run.link.href} key={index}>
            {run.link.text}
          </a>
        );
      })}
    </>
  );
}

function BlockView({ block }: { block: Block }) {
  if (block.kind === 'p') {
    return <p className={styles['p']} data-type-part="body"><Runs runs={block.runs} /></p>;
  }
  if (block.kind === 'h3') {
    return <h3 className={styles['h3']} data-type-part="heading">{block.text}</h3>;
  }
  if (block.kind === 'quote') {
    return (
      <blockquote className={styles['quote']}>
        <p className={styles['p']} data-type-part="body"><Runs runs={block.runs} /></p>
      </blockquote>
    );
  }
  const List = block.kind;
  return (
    <List className={styles['list']} data-spacing="gap">
      {block.items.map((item, index) => (
        <li className={styles['li']} data-type-part="body" key={index}><Runs runs={item} /></li>
      ))}
    </List>
  );
}

export function Prose({ blocks, variant = 'prose', className, measure }: ProseProps): ReactNode {
  return (
    <div
      className={[styles['root'], variant === 'note' ? styles['note'] : null, className].filter(Boolean).join(' ')}
      data-component="Prose"
      data-layout="Prose"
      {...measureAttrs(measure)}
      data-spacing="collapse"
    >
      {blocks.map((block, index) => <BlockView block={block} key={index} />)}
    </div>
  );
}
