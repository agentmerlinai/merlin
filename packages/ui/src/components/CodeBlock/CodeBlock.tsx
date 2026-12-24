import { Fragment, type ReactNode } from 'react';
import type { CodeRole } from '@merlin/theme/fonts';
import { Button } from '../Button/Button';
import { Surface } from '../Surface/Surface';
import styles from './CodeBlock.module.css';
import type { CodeBlockProps, CodeDocument, CodeTokenData } from './types';

export type { CodeBlockProps, CodeDocument, CodePresentation, CodeTokenData } from './types';

export type CodeTokenProps = {
  role: CodeRole;
  children: ReactNode;
};

export function CodeToken({ role, children }: CodeTokenProps) {
  return <span className={styles[role]} data-type-part="code">{children}</span>;
}

function AbstractToken({ token }: { token: CodeTokenData }) {
  /* The motif keeps real glyphs and one ink; role colour stays out of it. */
  if (token.content.trim() === '') return <span className={styles['space']}>{token.content}</span>;
  return (
    <span
      className={styles['token']}
      data-code-token
      data-code-role={token.role ?? 'plain'}
    >
      {token.content}
    </span>
  );
}

function Line({ tokens, number, abstract }: {
  tokens: readonly CodeTokenData[];
  number: number | undefined;
  abstract: boolean;
}) {
  return (
    <span className={styles['line']} data-code-line data-line={number}>
      <span className={styles['text']} data-code-text>
        {abstract
          ? tokens.map((token, index) => <AbstractToken token={token} key={index} />)
          : tokens.map((token, index) => token.role
            ? <CodeToken role={token.role} key={index}>{token.content}</CodeToken>
            : <Fragment key={index}>{token.content}</Fragment>)}
      </span>
    </span>
  );
}

function Header({ language, title, wrap }: { language: string; title: string | undefined; wrap: boolean | undefined }) {
  return (
    <div className={styles['header']}>
      <span className={styles['heading']} data-type-part="meta">
        <span className={styles['title']}>{title ?? language}</span>
        {title ? <span className={styles['language']}>{language}</span> : null}
      </span>
      <span className={styles['actions']}>
        <Button variant="ghost" size="sm" type="button" data-code-action="copy" aria-label={`Copy ${title ?? language} code`}>
          Copy
        </Button>
        <Button variant="ghost" size="sm" type="button" data-code-action="wrap" aria-pressed={wrap ?? false}>
          Wrap
        </Button>
      </span>
    </div>
  );
}

function linesOf(source: string, tokens?: CodeDocument): CodeDocument {
  return tokens ?? source.split('\n').map((line) => (line.length === 0 ? [] : [{ content: line }]));
}

export function CodeBlock({
  source, language, title, tokens, presentation = 'standard', lineNumbers = false, wrap = false, surface = 'well', className,
}: CodeBlockProps) {
  const abstract = presentation === 'abstract';
  if (abstract && wrap) throw new Error('code block: abstract presentation cannot wrap');
  const lines = linesOf(source, tokens);
  const label = `${title ?? language} code`;
  const classes = [
    styles['root'], abstract ? styles['abstract'] : '', lineNumbers ? styles['numbered'] : '', className,
  ].filter(Boolean).join(' ');
  return (
    <Surface
      surface={abstract || surface === 'none' ? 'none' : 'well'}
      className={classes}
      data-component="CodeBlock"
      data-code-block
      data-code-presentation={presentation}
      data-wrap={wrap ? 'true' : 'false'}
      role={abstract ? 'img' : undefined}
      aria-label={abstract ? label : undefined}
    >
      {abstract ? null : <Header language={language} title={title} wrap={wrap} />}
      <pre
        className={styles['pre']}
        data-type-part="code"
        tabIndex={abstract ? undefined : 0}
        aria-label={abstract ? undefined : label}
        aria-hidden={abstract ? true : undefined}
      >
        <code className={styles['code']} data-code-source>
          {lines.map((line, index) => (
            <Line key={index} tokens={line} number={lineNumbers ? index + 1 : undefined} abstract={abstract} />
          ))}
        </code>
      </pre>
      {abstract ? null : <span className="sr-only" role="status" aria-live="polite" data-code-status />}
    </Surface>
  );
}
