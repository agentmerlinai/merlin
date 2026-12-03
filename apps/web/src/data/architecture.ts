/* The architecture page reads the design documents themselves. Vite inlines
   the Markdown at build time, so the page ships no spec copy and no generated
   artifact to regenerate. The parser is pure and the data test feeds it the
   same text. */

import design from '../../../../Provider-Abstraction.md?raw';
import { buildArchitectureData } from './architecture-source.mjs';

const specs = import.meta.glob('../../../../specs/provider-abstraction/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const overview = Object.entries(specs).find(([path]) => path.endsWith('/00-overview.md'))?.[1];
if (!overview) throw new Error('architecture: missing 00-overview.md');

export const architecture = buildArchitectureData({ design, overview, specs });
