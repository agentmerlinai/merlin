import { createContext, useContext, type ReactNode } from 'react';
import { CodeBlock, type CodeBlockProps, type CodeDocument } from '@merlin/ui';

export type CodeHighlighter = (source: string, language: string) => CodeDocument;

const CodeHighlightContext = createContext<CodeHighlighter | undefined>(undefined);

/* The highlighter is supplied by the server entry. The client graph carries
   this context only, so Shiki never enters a browser bundle. */
export function CodeHighlightProvider({ highlight, children }: { highlight: CodeHighlighter; children: ReactNode }) {
  return <CodeHighlightContext.Provider value={highlight}>{children}</CodeHighlightContext.Provider>;
}

export function CodeSample(props: Omit<CodeBlockProps, 'tokens'>) {
  const highlight = useContext(CodeHighlightContext);
  const tokens = highlight?.(props.source, props.language);
  return <CodeBlock {...props} {...(tokens === undefined ? {} : { tokens })} />;
}
