import fs from 'node:fs';

export interface ParsedRule {
  at: string[];
  selector: string;
  body: string;
}

/* The stylesheet under static test. One loader for every suite: a moved or
   renamed sheet breaks in one place, and no test depends on its cwd. */
export const css: string = fs.readFileSync(new URL('../../apps/web/src/styles/site.css', import.meta.url), 'utf8');

/* The shell sheet is the one owner of chrome geometry. It is not a page: it
   publishes the row, edge, head slice and clearance that every page reads. */
export const chromeCss: string = fs.readFileSync(new URL('../../apps/web/src/styles/chrome.css', import.meta.url), 'utf8');

/* Every page sheet is held to the same token rule. A page that invents a
   palette is a second design system, even when it is one file. */
export const pageSheets: ReadonlyArray<readonly [string, string]> = [
  ['design-system', fs.readFileSync(new URL('../../apps/web/src/pages/design-system/styles.css', import.meta.url), 'utf8')],
  ['docs', fs.readFileSync(new URL('../../apps/web/src/pages/docs/styles.css', import.meta.url), 'utf8')],
  ['home', fs.readFileSync(new URL('../../apps/web/src/pages/home/styles.css', import.meta.url), 'utf8')],
  ['docs-shell', fs.readFileSync(new URL('../../apps/web/src/styles/docs.css', import.meta.url), 'utf8')],
  ['design-system-brands', fs.readFileSync(new URL('../../apps/web/src/pages/design-system-brands/styles.css', import.meta.url), 'utf8')],
];

/* A brace-aware reader, so a gate can ask "is this declaration inside the scrub
   layer?" instead of matching a line number. Each rule keeps the at-rule blocks
   that contain it; comments are dropped before parsing. */
export function parseRules(source: string): ParsedRule[] {
  /* `@import` is a statement, not a block: left in the prelude it would be
     read as the head of the first real rule. */
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@import[^;]+;/g, '');
  const rules: ParsedRule[] = [];
  const at: string[] = [];
  let prelude = '';
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (ch === '{') {
      const head = prelude.trim();
      prelude = '';
      if (head.startsWith('@')) {
        at.push(head.replace(/\s+/g, ' '));
        continue;
      }
      const end = clean.indexOf('}', i);
      rules.push({ at: [...at], selector: head.replace(/\s+/g, ' '), body: clean.slice(i + 1, end) });
      i = end;
      continue;
    }
    if (ch === '}') {
      at.pop();
      prelude = '';
      continue;
    }
    prelude += ch;
  }
  return rules;
}
