/* Lint is the primary enforcement layer: it runs in the editor, on the
   changed file, and first in CI. Every rule reads the engine's compiled token
   set and the authored component contracts, so a new token or role cannot
   drift from its guard.

   Generated sheets are output, not source. */
const plugin = new URL('./tools/stylelint-merlin/index.mjs', import.meta.url).pathname;

export default {
  plugins: [plugin],
  rules: {
    'merlin/token-known': true,
    'merlin/layer-token': true,
    'merlin/control-role': true,
    'merlin/size-role': true,
    'merlin/page-scope': true,
    'merlin/page-type': true,
    'merlin/art-scope': true,
    'merlin/page-spacing': true,
    'merlin/raw-length': true,
    'merlin/type-carries-leading': true,
    'merlin/variant-no-type-metric': true,
    'merlin/rhythm-token': true,
    'merlin/graphics-literal': true,
    'merlin/surface-role': true,
    'merlin/surface-stack': true,
    'merlin/composition-law': true,
    'merlin/spacing-model': true,
    'merlin/perimeter': true,
  },
  ignoreFiles: [
    '**/node_modules/**',
    'dist/**',
    'apps/web/public/**',
    'packages/theme/semantic.css',
    'packages/theme/properties.css',
    'packages/theme/icon-kits.css',
    'packages/theme/layout.css',
    'packages/theme/measure.css',
    'packages/theme/layers.css',
    'apps/web/src/diagrams/generated/**',
    /* Vendored KaTeX renderer sheet: scoped under .merlin-math, colour inherits;
       its em metrics are renderer geometry, not theme spacing. See the sheet header. */
    'packages/ui/src/internal/katex.module.css',
  ],
};
