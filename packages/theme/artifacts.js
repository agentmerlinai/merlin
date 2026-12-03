/* Pure artifact builders for the theme package. The writer lives in
   @merlin/docs-model/pipeline; this module only turns the engine into bytes.
   Keeping the writers out means a test or the dev server can build artifacts
   without touching the tree. */

import { CSS_HEADER, computeTheme, generateCSS } from './tokens.js';
import { iconKitGateCss } from './kits.js';
import { layoutCss } from './layout.js';
import { themeSchema } from './schema.js';

/* A shadow is not a colour: @property would reject it. Every other semantic
   token is colour-valued, including scrim and the elevation surfaces. */
const isNotColour = (key) => key.startsWith('--elevation-') && !key.endsWith('-surface');

function propertiesCss(theme) {
  const declarations = Object.entries(theme.semanticLight)
    .filter(([key]) => !isNotColour(key))
    .map(([key, value]) => `@property ${key} { syntax: '<color>'; inherits: true; initial-value: ${value}; }`)
    .join('\n');
  return `${CSS_HEADER}${declarations}\n`;
}

/* The keys are package-relative so the pipeline can map them to a repo path
   without a second table. */
export function themeArtifacts(theme = computeTheme()) {
  return new Map([
    ['semantic.css', `${CSS_HEADER}${generateCSS(undefined, false)}`],
    ['properties.css', propertiesCss(theme)],
    ['icon-kits.css', iconKitGateCss()],
    ['layout.css', layoutCss()],
    ['schema.json', `${JSON.stringify(themeSchema(), null, 2)}\n`],
  ]);
}
