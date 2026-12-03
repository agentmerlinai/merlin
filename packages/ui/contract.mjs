/* The component behavior contract is one schema shared by the manifest
   generator and its conformance test. A new role or name source is added
   here once; both gates follow. */

/* The declared role vocabulary stays small on purpose. A component names the
   roles it actually exposes, never a role it would like to have. */
export const CONTRACT_ROLES = Object.freeze([
  'button',
  'link',
  'textbox',
  'list',
  'table',
  'group',
  'article',
  'status',
  'generic',
  'none',
]);

/* Where the accessible name comes from. `summary` is the native details
   summary; `prop` is a prop the caller must supply. */
export const CONTRACT_NAME_FROM = Object.freeze(['content', 'prop', 'label', 'summary', 'none']);

/* A control is a component whose accessible role asks for input. Its type reads
   must come from the UI family; a prose role would carry paragraph leading into
   the control's box. The first role names the component's own root; later roles
   belong to its parts, so a table that contains a row toggle is not a control. */
export const CONTROL_CONTRACT_ROLES = Object.freeze(['button', 'textbox']);

/* A page composes a kit component; it may not reopen a recipe the kit retired. */
export const RETIRED_PAGE_SELECTORS = Object.freeze([
  'btn', 'story-chip', 'ds-chip', 'arch-check-toggle', 'arch-check-mark',
]);

const SECTION_KEY = /^[a-z][a-z0-9-]*$/;

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim().length > 0;

/* Returns every defect at once, so a generator failure names the whole
   contract rather than the first line. */
export function contractProblems(contract) {
  if (!isObject(contract)) return ['contract must be an object'];
  const problems = [];
  const { a11y } = contract;

  if (!isObject(a11y)) {
    problems.push('a11y must be an object');
  } else {
    if (!Array.isArray(a11y.roles) || a11y.roles.length === 0) {
      problems.push('a11y.roles must be a non-empty array');
    } else {
      for (const role of a11y.roles) {
        if (!CONTRACT_ROLES.includes(role)) problems.push(`unknown role "${role}"`);
      }
      if (new Set(a11y.roles).size !== a11y.roles.length) problems.push('a11y.roles repeats a role');
    }
    if (!Array.isArray(a11y.keyboard)) {
      problems.push('a11y.keyboard must be an array');
    } else {
      for (const key of a11y.keyboard) {
        if (!isText(key)) problems.push('a11y.keyboard entries must be non-empty strings');
      }
    }
    if (!CONTRACT_NAME_FROM.includes(a11y.nameFrom)) {
      problems.push(`a11y.nameFrom must be one of ${CONTRACT_NAME_FROM.join(', ')}`);
    }
  }

  if (!Array.isArray(contract.behavior) || contract.behavior.length === 0) {
    problems.push('behavior must be a non-empty array');
  } else {
    for (const statement of contract.behavior) {
      if (!isText(statement)) problems.push('behavior entries must be non-empty strings');
    }
  }

  const { typography } = contract;
  if (typography !== undefined) {
    if (!isObject(typography)) {
      problems.push('typography must be an object');
    } else {
      for (const key of Object.keys(typography)) {
        if (key !== 'sizes') problems.push(`typography: unknown key "${key}"`);
      }
      const { sizes } = typography;
      if (!isObject(sizes) || Object.keys(sizes).length === 0) {
        problems.push('typography.sizes must be a non-empty object');
      } else {
        for (const [size, role] of Object.entries(sizes)) {
          if (!SECTION_KEY.test(size)) problems.push(`typography.sizes: invalid size "${size}"`);
          if (!SECTION_KEY.test(role)) problems.push(`typography.sizes.${size}: invalid role "${role}"`);
        }
      }
    }
  }

  return problems;
}
