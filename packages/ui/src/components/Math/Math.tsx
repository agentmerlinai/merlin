import styles from './Math.module.css';

import type { MathProps } from './types';

export type { MathProps } from './types';

/* A dumb presenter for compiler-generated math markup. The `merlin-math`
   class is the scope the vendored renderer sheet hangs from (internal/katex.module.css);
   the module class carries only the kit tokens. Markup arrives pre-rendered
   (visual HTML plus hidden MathML for assistive tech), so this component
   owns no converter and ships no math JavaScript. */
export function Math({ markup, display = true, label, className }: MathProps) {
  if (!markup) throw new Error('math: markup is required (compile the TeX at generate time)');
  /* Inline math flows inside prose: a span, never a figure, so the run sits
     on the text baseline. A label names a block, so it forces block pose. */
  if (!display && !label) {
    return (
      <span className={['merlin-math', styles['inline'], className].filter(Boolean).join(' ')} data-component="Math">
        <span dangerouslySetInnerHTML={{ __html: markup }} />
      </span>
    );
  }
  return (
    <figure className={['merlin-math', styles['root'], className].filter(Boolean).join(' ')} data-component="Math" data-display={display || undefined}>
      {label ? <figcaption className={styles['label']} data-type-part="meta">{label}</figcaption> : null}
      {/* Markup is converter output keyed by authored TeX in the generated
          artifact — the surface catalog accepts data, never markup, so no
          author string reaches this sink uncompiled. */}
      <div className={styles['body']} dangerouslySetInnerHTML={{ __html: markup }} />
    </figure>
  );
}
