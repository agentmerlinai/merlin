/* Pure artifact builders for the theme package. The writer lives in
   @merlin/site/pipeline; this module only turns the engine into bytes.
   Keeping the writers out means a test or the dev server can build artifacts
   without touching the tree. */

import { CSS_HEADER, computeTheme, generateCSS } from './tokens.ts';
import type { Theme } from './tokens.ts';
import { iconKitGateCss } from './kits.ts';
import { layoutCss } from './layout.ts';
import { measureCss } from './measure.ts';
import { layersCss } from './layers.ts';
import { themeSchema } from './schema.ts';

/* A shadow and its cast are not colours: @property would reject them. Art roles
   are colour aliases, not typed values, and their initial value is another
   token; @property initial values cannot be `var()`. Every other semantic token
   is colour-valued. */
const isNotRegisteredColour = (key: string): boolean =>
  (key.startsWith('--elevation-') && !key.endsWith('-surface')) || key.startsWith('--art-');

function propertiesCss(theme: Theme): string {
  const declarations = Object.entries(theme.semanticLight)
    .filter(([key]) => !isNotRegisteredColour(key))
    .map(([key, value]) => `@property ${key} { syntax: '<color>'; inherits: true; initial-value: ${value}; }`)
    .join('\n');
  return `${CSS_HEADER}${declarations}\n`;
}

/* The keys are package-relative so the pipeline can map them to a repo path
   without a second table. */
export function themeArtifacts(theme: Theme = computeTheme()): Map<string, string> {
  return new Map([
    ['semantic.css', `${CSS_HEADER}${generateCSS(undefined, false)}`],
    ['properties.css', propertiesCss(theme)],
    ['icon-kits.css', iconKitGateCss()],
    ['layout.css', layoutCss()],
    ['measure.css', measureCss()],
    ['layers.css', `${CSS_HEADER}${layersCss()}`],
    ['schema.json', `${JSON.stringify(themeSchema(), null, 2)}\n`],
  ]);
}
