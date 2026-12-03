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
    'merlin/control-role': true,
    'merlin/size-role': true,
    'merlin/page-scope': true,
    'merlin/type-carries-leading': true,
    'merlin/variant-no-type-metric': true,
    'merlin/rhythm-token': true,
  },
  ignoreFiles: [
    '**/node_modules/**',
    'dist/**',
    'apps/web/public/**',
    'packages/theme/semantic.css',
    'packages/theme/properties.css',
    'packages/theme/icon-kits.css',
    'packages/theme/layout.css',
  ],
};
