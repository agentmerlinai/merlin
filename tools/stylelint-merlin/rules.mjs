/* One rule per policy. Every rule reads the compiled engine context, so a
   token or role that the engine does not emit cannot pass a sheet. */

import stylelint from 'stylelint';
import { isKitSheet, isPageSheet, componentOf, lintContext } from './context.mjs';

const { ruleMessages, validateOptions, report } = stylelint.utils;

const VAR = /var\(\s*(--[\w-]+)\s*(,)?/g;
const METRICS = /var\(--font-metrics-([a-z][\w-]*)\)/;
const SIZE_ROLE = /var\(--font-size-([a-z][\w-]*)\)/;
const SIZE_TOKEN = /var\(--font-size-[a-z][\w-]*\)/;
const METRICS_PAIR = /var\(--font-metrics-[a-z][\w-]*\)/;
const LEADING_TOKEN = /^var\(--(?:font-leading-[a-z][\w-]*|[a-z][\w-]*-leading)\)$/;
const CLASS = /\.(-?[_a-zA-Z][\w-]*)/g;
const RHYTHM = /var\(--space-\d/;

function declarationsOf(rule) {
  return new Map(rule.nodes
    .filter((node) => node.type === 'decl')
    .map((node) => [node.prop, node.value]));
}

function classNames(selector) {
  return [...selector.matchAll(CLASS)].map((match) => match[1]);
}

function ruleFor(root, name) {
  let found = null;
  root.walkRules((rule) => {
    if (!found && classNames(rule.selector).includes(name)) found = rule;
  });
  return found;
}

/* The effective type role of a rule: its own metrics pair, or the size role
   when it only swaps a length. A rule that declares neither inherits. */
function fontRole(rule) {
  if (!rule) return null;
  const decls = declarationsOf(rule);
  return decls.get('font')?.match(METRICS)?.[1]
    ?? decls.get('font-size')?.match(SIZE_ROLE)?.[1]
    ?? null;
}

function hasFallback(value, token) {
  return new RegExp(`var\\(\\s*${token}\\s*,`).test(value);
}

function tokenKnown({ root, file, context, reject }) {
  if (!isKitSheet(file)) return;
  const local = new Set();
  root.walkDecls((decl) => { if (decl.prop.startsWith('--')) local.add(decl.prop); });
  root.walkAtRules('property', (at) => local.add(at.params.trim()));
  root.walkDecls((decl) => {
    for (const match of decl.value.matchAll(VAR)) {
      const token = match[1];
      if (context.tokens.has(token) || local.has(token) || token.startsWith('--_')) continue;
      if (hasFallback(decl.value, token)) continue;
      reject(decl, token, `Unknown design token "${token}"; the engine does not emit it.`);
    }
  });
}

function controlRole({ root, file, context, reject }) {
  const component = componentOf(file, context);
  if (!component) return;
  /* The first role names the component's own root. Later roles belong to its
     parts, so a table that contains a row toggle is not a control. */
  const control = context.controlRoles.has(component.contract.a11y.roles[0]);
  if (!control) return;
  root.walkDecls((decl) => {
    if (!/^font(?:-size|-leading)?$/.test(decl.prop)) return;
    for (const match of decl.value.matchAll(/var\(--font-(?:metrics|size|leading)-([a-z][\w-]*)\)/g)) {
      const role = match[1];
      if (context.uiRoles.has(role)) continue;
      reject(decl, role, `Control ${component.name} reads prose role "${role}"; read a UI role.`);
    }
  });
}

function sizeRole({ root, file, context, reject }) {
  const sizes = componentOf(file, context)?.contract.typography?.sizes;
  if (!sizes) return;
  const base = ruleFor(root, 'root');
  for (const [size, expected] of Object.entries(sizes)) {
    const rule = ruleFor(root, size);
    if (!rule) {
      reject(root, `.${size}`, `.${size} has no rule; the contract declares "${expected}".`);
      continue;
    }
    const actual = fontRole(rule) ?? fontRole(base);
    if (actual === expected) continue;
    reject(rule, `.${size}`, `.${size} reads "${actual ?? 'nothing'}"; the contract declares "${expected}".`);
  }
}

function pageScope({ root, file, context, reject }) {
  if (!isPageSheet(file)) return;
  root.walkRules((rule) => {
    for (const selector of rule.selectors) {
      for (const name of classNames(selector)) {
        if (!context.retired.has(name)) continue;
        reject(rule, selector, `Page selector ".${name}" reopens a retired recipe; compose @merlin/ui.`);
      }
    }
    if (rule.selector.includes('[data-table-toggle]') ||
      /(?:^|[\s>+~,])summary(?=$|[\s>+~,.:#\[])/.test(rule.selector)) {
      reject(rule, rule.selector, 'A page styles no disclosure control; the kit owns its pose.');
    }
  });
}

function typeCarriesLeading({ root, file, reject }) {
  if (!isKitSheet(file)) return;
  root.walkRules((rule) => {
    const decls = declarationsOf(rule);
    const size = decls.get('font-size');
    const leading = decls.get('line-height');
    const shorthand = decls.get('font');
    if (size) {
      if (!SIZE_TOKEN.test(size)) reject(rule, size, 'font-size must read a type role.');
      if (!leading && !shorthand) reject(rule, 'font-size', 'font-size without a leading; an ancestor would decide the box.');
    }
    if (leading && !LEADING_TOKEN.test(leading)) reject(rule, leading, 'line-height must read a leading token.');
    if (shorthand && !METRICS_PAIR.test(shorthand)) reject(rule, shorthand, 'The font shorthand must carry --font-metrics-*.');
  });
}

function variantNoTypeMetric({ root, file, context, reject }) {
  const component = componentOf(file, context);
  const keys = new Set(Object.values(component?.variants ?? {}).flat());
  if (keys.size === 0) return;
  root.walkRules((rule) => {
    const last = rule.selector.split(/[\s>+~]+/).pop();
    const variant = classNames(last).find((name) => keys.has(name));
    if (!variant) return;
    for (const owned of ['line-height', 'font-size', 'height', 'min-height']) {
      if (!declarationsOf(rule).has(owned)) continue;
      reject(rule, owned, `${component.name}.${variant} owns ${owned}; swap the role token instead.`);
    }
  });
}

function rhythmToken({ root, file, reject }) {
  if (!isKitSheet(file)) return;
  root.walkDecls((decl) => {
    if (!RHYTHM.test(decl.value)) return;
    reject(decl, '--space', 'A kit sheet reads a rhythm token, not a space rung.');
  });
}

export const CHECKS = {
  tokenKnown,
  controlRole,
  sizeRole,
  pageScope,
  typeCarriesLeading,
  variantNoTypeMetric,
  rhythmToken,
};

export function defineRule(ruleName, message, check) {
  const messages = ruleMessages(ruleName, { rejected: message });
  const rule = (primary) => (root, result) => {
    if (!validateOptions(result, ruleName, { actual: primary, possible: [true] })) return;
    const file = root.source?.input?.file ?? '';
    const reject = (node, word, detail) => report({
      result, ruleName, node, word, message: messages.rejected(detail),
    });
    check({ root, file, context: lintContext(), reject });
  };
  rule.ruleName = ruleName;
  rule.messages = messages;
  return rule;
}
