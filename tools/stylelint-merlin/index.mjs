import stylelint from 'stylelint';
import { CHECKS, defineRule } from './rules.mjs';

/* One plugin per policy, so a sheet can adopt a rule independently and a
   failure names exactly one thing. */
const RULES = {
  'merlin/token-known': CHECKS.tokenKnown,
  'merlin/layer-token': CHECKS.layerToken,
  'merlin/control-role': CHECKS.controlRole,
  'merlin/size-role': CHECKS.sizeRole,
  'merlin/page-scope': CHECKS.pageScope,
  'merlin/page-type': CHECKS.pageType,
  'merlin/art-scope': CHECKS.artScope,
  'merlin/page-spacing': CHECKS.pageSpacing,
  'merlin/raw-length': CHECKS.rawLength,
  'merlin/type-carries-leading': CHECKS.typeCarriesLeading,
  'merlin/variant-no-type-metric': CHECKS.variantNoTypeMetric,
  'merlin/rhythm-token': CHECKS.rhythmToken,
  'merlin/graphics-literal': CHECKS.graphicsLiteral,
  'merlin/surface-role': CHECKS.surfaceRole,
  'merlin/surface-stack': CHECKS.surfaceStack,
  'merlin/composition-law': CHECKS.compositionLaw,
  'merlin/spacing-model': CHECKS.spacingModel,
  'merlin/perimeter': CHECKS.perimeter,
};

export default Object.entries(RULES).map(([name, check]) =>
  stylelint.createPlugin(name, defineRule(name, (detail) => detail, check)));
