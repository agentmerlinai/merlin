import stylelint from 'stylelint';
import { CHECKS, defineRule } from './rules.mjs';

/* One plugin per policy, so a sheet can adopt a rule independently and a
   failure names exactly one thing. */
const RULES = {
  'merlin/token-known': CHECKS.tokenKnown,
  'merlin/control-role': CHECKS.controlRole,
  'merlin/size-role': CHECKS.sizeRole,
  'merlin/page-scope': CHECKS.pageScope,
  'merlin/type-carries-leading': CHECKS.typeCarriesLeading,
  'merlin/variant-no-type-metric': CHECKS.variantNoTypeMetric,
  'merlin/rhythm-token': CHECKS.rhythmToken,
};

export default Object.entries(RULES).map(([name, check]) =>
  stylelint.createPlugin(name, defineRule(name, (detail) => detail, check)));
