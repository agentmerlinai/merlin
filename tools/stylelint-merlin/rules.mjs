/* One rule per policy. Every rule reads the compiled engine context, so a
   token or role that the engine does not emit cannot pass a sheet. */

import stylelint from 'stylelint';
import { isChromeSheet, isKitSheet, isLayoutSheet, isPageSheet, componentOf, lintContext } from './context.mjs';

const { ruleMessages, validateOptions, report } = stylelint.utils;

const VAR = /var\(\s*(--[\w-]+)\s*(,)?/g;
const METRICS = /var\(--font-metrics-([a-z][\w-]*)\)/;
const TEXT_STYLE = /var\(--text-([a-z][\w-]*)\)/;
const SIZE_ROLE = /var\(--font-size-([a-z][\w-]*)\)/;
const SIZE_TOKEN = /var\(--font-size-[a-z][\w-]*\)/;
const METRICS_PAIR = /var\(--font-metrics-[a-z][\w-]*\)/;
const LEADING_TOKEN = /^var\(--(?:font-leading-[a-z][\w-]*|[a-z][\w-]*-leading)\)$/;
const CLASS = /\.(-?[_a-zA-Z][\w-]*)/g;
const RHYTHM = /var\(--space-\d/;

/* A page's only art is the block it marks `data-art`: illustration geometry and
   type may read the art unit there and nowhere else. `--page-u` is 1px at the
   default density, so a document value written in it is a raw value the scale
   cannot reach. */
const ART = '[data-art]';
const artScoped = (rule) => (rule.selectors ?? [rule.selector ?? '']).some((selector) => selector.includes(ART));

const SPACING = /^(?:padding|margin|gap|row-gap|column-gap)(?:-(?:block|inline)(?:-(?:start|end))?|-(?:top|right|bottom|left))?$/;
/* `ch` is a measure: it is relative to the face, so it moves with the type
   role and cannot pin a fixed length. Every other unit is a raw value. */
const RAW_LENGTH = /(?<![\w-])\d*\.?\d+(?:px|rem|em|vw|vh|vmin|vmax|pt)(?![\w-])/;
const BARE = /^(?:0|auto|none|inherit|initial|unset|revert|revert-layer)$/;
const TYPE_RESET = /^(?:inherit|initial|unset|revert|revert-layer)$/;
const bareSpacing = (value) => value.split(/\s+/).every((part) => /^(?:0|auto|none)$/.test(part));
const WEIGHT = /^(?:var\(--(?:weight|font-weight)-[a-z][\w-]*\)|normal|bold|inherit)$/;
const TRACKING = /^(?:var\(--font-tracking-[a-z][\w-]*\)|var\(--text-[a-z][\w-]*-tracking\)|normal|0)$/;
const FAMILY = /^var\(--font-[a-z][\w-]*\)/;
const CHROME_TOKEN = /^--(?:nav-h|chrome-h|chrome-edge)$/;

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

/* The effective type role of a rule: its own composite style, or the size role
   when it only swaps a length. A rule that declares neither inherits. */
function fontRole(rule) {
  if (!rule) return null;
  const decls = declarationsOf(rule);
  return decls.get('font')?.match(TEXT_STYLE)?.[1]
    ?? decls.get('font')?.match(METRICS)?.[1]
    ?? decls.get('font-size')?.match(SIZE_ROLE)?.[1]
    ?? null;
}

function hasFallback(value, token) {
  return new RegExp(`var\\(\\s*${token}\\s*,`).test(value);
}

function tokenKnown({ root, file, context, reject }) {
  if (!isKitSheet(file) && !isChromeSheet(file) && !isLayoutSheet(file) && !isPageSheet(file)) return;
  const local = new Set();
  root.walkDecls((decl) => { if (decl.prop.startsWith('--')) local.add(decl.prop); });
  root.walkAtRules('property', (at) => local.add(at.params.trim()));
  root.walkDecls((decl) => {
    for (const match of decl.value.matchAll(VAR)) {
      const token = match[1];
      if (context.tokens.has(token) || context.authored.has(token) || local.has(token)
        || token.startsWith('--_')) continue;
      if (hasFallback(decl.value, token)) continue;
      reject(decl, token, `Unknown design token "${token}"; no authored or engine sheet emits it.`);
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
    for (const style of decl.value.matchAll(/var\(--text-([a-z][\w-]*)\)/g)) {
      const scale = context.styles[style[1]]?.scale;
      if (scale && context.uiRoles.has(scale)) continue;
      reject(decl, style[1], `Control ${component.name} reads style "${style[1]}"; read a UI style.`);
    }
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
    if (/(?:^|[\s>+~,])(?:ul|ol)\s*[>+~]?\s+(?:ul|ol)(?=$|[\s>+~,.:#\[])/.test(rule.selector)) {
      reject(rule, rule.selector, 'A page owns no nested-list indentation; compose NestedList.');
    }
  });
  /* The shell publishes the chrome; a page only reads it. A second definition
     is how the head drifted into the panel frame. */
  root.walkDecls((decl) => {
    if (!CHROME_TOKEN.test(decl.prop)) return;
    reject(decl, decl.prop, `Page sheet declares chrome token "${decl.prop}"; chrome.css owns it.`);
  });
}

/* A page's type is a role tuple. Outside the art block every face, size,
   leading, weight and tracking must read the engine, so a density or config
   change moves the document with it and no page invents a second scale. */
function pageType({ root, file, reject }) {
  if (!isPageSheet(file)) return;
  root.walkRules((rule) => {
    if (artScoped(rule)) return;
    const decls = declarationsOf(rule);
    const size = decls.get('font-size');
    const shorthand = decls.get('font');
    if (size) {
      if (!SIZE_TOKEN.test(size)) {
        reject(rule, size, 'Page type must read a --font-size role.');
      } else if (!decls.has('line-height') && !shorthand) {
        reject(rule, size, 'Page font-size without a leading token; the role tuple owns both.');
      }
    }
    if (decls.has('line-height') && !LEADING_TOKEN.test(decls.get('line-height'))) {
      reject(rule, decls.get('line-height'), 'Page line-height must read a leading token.');
    }
    if (shorthand && !BARE.test(shorthand) && !METRICS_PAIR.test(shorthand) && !TEXT_STYLE.test(shorthand)) {
      reject(rule, shorthand, 'Page font shorthand must carry --text-<style> or --font-metrics-*.');
    }
  });
  root.walkDecls((decl) => {
    if (artScoped(decl.parent)) return;
    if (decl.prop === 'font-family' && !FAMILY.test(decl.value)) {
      reject(decl, decl.value, 'Page font-family must read a --font-* token.');
    }
    if (decl.prop === 'font-weight' && !WEIGHT.test(decl.value)) {
      reject(decl, decl.value, 'Page font-weight must read a --weight-* token.');
    }
    if (decl.prop === 'letter-spacing' && !TRACKING.test(decl.value)) {
      reject(decl, decl.value, 'Page letter-spacing must read a --font-tracking-* token.');
    }
  });
}

/* The art unit is invisible to a document: any use outside `data-art` is
   geometry the scale cannot reach. Custom properties are the unit's declared
   home, so an art token may still be defined on a plain selector. */
function artScope({ root, file, reject }) {
  if (!isPageSheet(file)) return;
  root.walkDecls((decl) => {
    if (decl.prop.startsWith('--')) return;
    if (!decl.value.includes('--page-u')) return;
    if (artScoped(decl.parent)) return;
    /* A keyframe stop has no selector, so it cannot carry `data-art`. Its track
       is only applied to art elements; the motion distance follows the unit. */
    if (decl.parent.parent?.name === 'keyframes') return;
    reject(decl, '--page-u', 'The art unit belongs under [data-art]; read a space, layout, or measure token.');
  });
}

/* Document spacing is a scale step. A raw length is a value no density can
   reach; a bare zero is a reset and stays legal. */
function pageSpacing({ root, file, reject }) {
  if (!isPageSheet(file) && !isLayoutSheet(file)) return;
  root.walkDecls((decl) => {
    if (!SPACING.test(decl.prop)) return;
    if (artScoped(decl.parent) || bareSpacing(decl.value)) return;
    if (RAW_LENGTH.test(decl.value)) {
      reject(decl, decl.value, 'Page spacing must read a scale token, not a raw length.');
      return;
    }
    if (!/var\(--/.test(decl.value)) {
      reject(decl, decl.value, 'Page spacing must read a scale token.');
    }
  });
}

/* Every authored sheet names a length through a token. The only raw numbers
   are a token definition and a hairline the theme already owns. */
function rawLength({ root, file, reject }) {
  if (!isPageSheet(file) && !isChromeSheet(file) && !isLayoutSheet(file)) return;
  root.walkDecls((decl) => {
    if (decl.prop.startsWith('--')) return;
    if (!RAW_LENGTH.test(decl.value)) return;
    reject(decl, decl.value, 'Authored sheet spells a raw length; read a token.');
  });
}

function typeCarriesLeading({ root, file, reject }) {
  if (!isKitSheet(file) && !isChromeSheet(file)) return;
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
    if (shorthand && !TYPE_RESET.test(shorthand) && !TEXT_STYLE.test(shorthand)) {
      reject(rule, shorthand, 'A kit sheet reads one composite style: font: var(--text-<style>).');
    }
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

/* A surface is a box that holds content, so it is an element. A pseudo can
   carry a decoration; it cannot hold the label it describes, and content in a
   second box is how the chip's pad, its radius, and its target drifted apart. */
function surfaceRole({ root, file, reject }) {
  if (!isPageSheet(file) && !isChromeSheet(file) && !isKitSheet(file) && !isLayoutSheet(file)) return;
  const PAINT = /^(?:background|background-color|border|border-(?:top|right|bottom|left|block|inline)(?:-(?:start|end|color|width))?|box-shadow|outline)$/;
  root.walkRules((rule) => {
    if (artScoped(rule)) return;
    const selector = (rule.selectors ?? [rule.selector ?? '']).join(', ');
    if (!/::(?:before|after)\b/.test(selector)) return;
    const decls = declarationsOf(rule);
    const paints = [...decls.keys()].some((prop) => PAINT.test(prop));
    const rounded = decls.has('border-radius');
    const positioned = decls.get('position') === 'absolute' && decls.has('inset');
    if (!(paints && rounded && positioned)) return;
    reject(rule, selector, `Pseudo ${selector} paints a surface; a surface is an element with content.`);
  });
}

/* A page sheet composes surfaces; it never paints a frame or copies a role
   class. Elevation shadows and the surface classes belong to the surface
   stack and its depth guard (`composition.surface`). */
const SURFACE_CLASS = /\.surface-(?:panel|well|plate)\b/;
const isPaint = (value) => {
  const trimmed = (value ?? '').trim();
  return trimmed !== '' && !/^(?:transparent|none|0)$/.test(trimmed);
};

function surfaceStack({ root, file, reject }) {
  if (!isPageSheet(file)) return;
  root.walkRules((rule) => {
    const selector = (rule.selectors ?? [rule.selector ?? '']).join(', ');
    if (SURFACE_CLASS.test(selector)) {
      reject(rule, selector, 'composition.surface: a page sheet cannot copy a surface role class; compose <Surface>.');
    }
    const decls = declarationsOf(rule);
    const shadow = decls.get('box-shadow');
    if (!isPaint(shadow)) return;
    /* A transient overlay lifts above the page; that cast is the layer's, not
       a nested frame's. Static page boxes own no shadow. */
    const floating = /^(?:absolute|fixed)$/.test(decls.get('position') ?? '')
      || /var\(--layer-(?:floating|transient)\)/.test(decls.get('z-index') ?? '')
      || /(?:popover|dialog)/.test(selector);
    if (!floating) {
      reject(rule, shadow, 'composition.surface: a page sheet paints no elevation shadow; compose a panel.');
    }
  });
}

/* A kit sheet reads a named graphics length. A literal unit multiple is a
   second scale the theme cannot move; the var-by-var form stays legal
   because it scales a measured size, not a spelled one. */
const GRAPHICS_LITERAL = /-?\d+(?:\.\d+)?\s*\*\s*var\(--graphics-unit\)|var\(--graphics-unit\)\s*\*\s*-?\d+(?:\.\d+)?/;

function graphicsLiteral({ root, file, reject }) {
  if (!isKitSheet(file)) return;
  root.walkDecls((decl) => {
    if (!GRAPHICS_LITERAL.test(decl.value)) return;
    reject(decl, decl.value, 'A kit sheet reads a --graphics-* token, not a unit literal.');
  });
}

function rhythmToken({ root, file, reject }) {
  if (!isKitSheet(file)) return;
  root.walkDecls((decl) => {
    if (!RHYTHM.test(decl.value)) return;
    reject(decl, '--space', 'A kit sheet reads a rhythm token, not a space rung.');
  });
}


const normalizeFile = (file) => file?.replaceAll('\\', '/') ?? '';
const TRACKS = ['grid-template-columns', 'grid-template-rows', 'grid-template-areas'];
const DERIVED_TRACK = /calc\(\s*var\(--layout-max\)\s*\//;
const LAYOUT_FRACTION = /calc\(\s*var\(--layout-max\)/;
const NUMERIC_SPAN = /\bspan\s+\d+/;
const PAGE_CONTAINER = /(?:^|[\s>+~])\.(?:wrap|grid)(?![\w-])/;
const CH_MEASURE = /(?:^|\s)(?:0|[1-9]\d*(?:\.\d+)?)ch(?![\w-])/;

function compositionLaw({ root, file, reject }) {
  const page = isPageSheet(file);
  const kit = isKitSheet(file);
  const layout = isLayoutSheet(file);
  if (!page && !kit && !layout) return;
  root.walkRules((rule) => {
    const decls = declarationsOf(rule);
    const tracks = TRACKS.map((prop) => decls.get(prop)).filter(Boolean).join(' ');
    if (page) {
      if (tracks) reject(rule, 'grid-template', 'A page sheet cannot define tracks; use an L2 frame slot.');
      if (PAGE_CONTAINER.test(rule.selector)) {
        reject(rule, rule.selector, 'A page sheet cannot redefine .wrap or .grid.');
      }
    }
    if (DERIVED_TRACK.test(tracks)) {
      reject(rule, tracks, 'A track cannot be a fraction of --layout-max; use a slot span.');
    }
    if ((page || layout) && NUMERIC_SPAN.test(decls.get('grid-column') ?? '')) {
      reject(rule, decls.get('grid-column'), 'A span is a semantic layout role, not a literal column count.');
    }
    if (page || layout) {
      for (const [prop, value] of decls) {
        if (LAYOUT_FRACTION.test(value)) {
          reject(rule, value, 'Geometry reads a layout role or token, not a fraction of --layout-max.');
        }
      }
    }
    if (page && /--layout-gutter/.test(decls.get('gap') ?? '')) {
      reject(rule, decls.get('gap'), 'A grid gap reads --grid-gap; the gutter is the page inset.');
    }
    if (kit || layout || page) {
      for (const prop of ['width', 'inline-size', 'max-width', 'max-inline-size']) {
        if (CH_MEASURE.test(decls.get(prop) ?? '')) {
          reject(rule, decls.get(prop), 'Name a text role with data-measure; do not write a character width.');
        }
      }
    }
  });

  if (!page && !layout) return;
  root.walkAtRules((at) => {
    /* A window ladder comes from a generated layout utility. A container query
       reads the widget's own measure, which no rung can express, so a page
       sheet may name that measure. */
    if (at.name !== 'media') return;
    if (/\d(?:px|rem|em)\b/.test(at.params)) {
      reject(at, at.params, 'A window breakpoint comes from a generated layout utility, not a page literal.');
    }
  });
}

/* A layout composes the page; it does not draw its frame. One physical edge
   has one owner (`composition.boundary`), so a perimeter on a layout sheet
   would double the frame's stroke. A single-side divider stays legal: it
   separates two bands without claiming the page edge. */
const PERIMETER = /^border(?:-(?:width|block|inline))?$/;
const SIDE_BORDER = /^border-(?:top|right|bottom|left)$/;
const PERIMETER_MESSAGE = 'composition.boundary: the frame owns the page edge; a layout paints no perimeter.';

function perimeter({ root, file, reject }) {
  if (!isLayoutSheet(file)) return;
  root.walkRules((rule) => {
    const decls = declarationsOf(rule);
    if ([...decls.keys()].some((prop) => PERIMETER.test(prop))) {
      reject(rule, rule.selector, PERIMETER_MESSAGE);
      return;
    }
    if ([...decls.keys()].filter((prop) => SIDE_BORDER.test(prop)).length >= 3) {
      reject(rule, rule.selector, PERIMETER_MESSAGE);
    }
  });
}

/* A layout declares one spacing model. The container's own mechanism must
   match it; child relationships are measured in the browser because CSS
   cannot see a slot's children from the container's sheet. */
const LAYOUT_MODEL = new Map([
  ['page-frame', 'gap'],
  ['document-frame', 'gap'],
  ['document-frame__main', 'gap'],
  ['page-header', 'gap'],
  ['page-section', 'gap'],
  ['layout-grid', 'gap'],
  ['layout-split', 'gap'],
  ['layout-stack', 'collapse'],
]);

function spacingModel({ root, file, context, reject }) {
  const component = componentOf(file, context);
  const model = isLayoutSheet(file) ? null : component?.contract?.spacing;
  if (!isLayoutSheet(file) && !model) return;
  root.walkRules((rule) => {
    const names = classNames(rule.selector);
    const declared = isLayoutSheet(file)
      ? names.map((name) => LAYOUT_MODEL.get(name)).find(Boolean)
      : names.includes('root') ? model : null;
    if (!declared) return;
    const decls = declarationsOf(rule);
    if (declared === 'collapse') {
      for (const prop of ['gap', 'row-gap', 'column-gap']) {
        if (decls.has(prop)) reject(rule, decls.get(prop), `A collapse layout cannot declare ${prop}; block margins own the rhythm.`);
      }
      const display = decls.get('display');
      if (display && /^(?:inline-)?(?:flex|grid)$/.test(display)) {
        reject(rule, display, 'A collapse layout is block flow, not flex or grid.');
      }
      return;
    }
    const display = decls.get('display');
    if (display && /^(?:flow-root|block)$/.test(display)) {
      reject(rule, display, 'A gap layout is flex or grid; block flow would stop the gap.');
    }
  });
}

/* Paint order is one table. A raw integer in a z-index is a second order that
   no role can see; a layer token is the only name a sheet may read. */
function layerToken({ root, reject }) {
  root.walkDecls('z-index', (decl) => {
    if (decl.value === 'auto') return;
    if (/^var\(--layer-[a-z]+\)$/.test(decl.value)) return;
    if (/^var\(--z-local-[a-z0-9-]+\)$/.test(decl.value)) return;
    reject(decl, decl.value, 'z-index reads a layer token; a raw number is a second paint order.');
  });
}

export const CHECKS = {
  tokenKnown,
  layerToken,
  controlRole,
  sizeRole,
  pageScope,
  pageType,
  artScope,
  pageSpacing,
  rawLength,
  typeCarriesLeading,
  variantNoTypeMetric,
  rhythmToken,
  graphicsLiteral,
  surfaceRole,
  surfaceStack,
  compositionLaw,
  spacingModel,
  perimeter,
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
