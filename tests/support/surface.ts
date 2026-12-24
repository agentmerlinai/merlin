/* The painted surface law. A visual unit paints at most two surfaces
   (`composition.surface`): one outer frame and one inner artifact. The probe
   reads DOM roles, so it catches raw classes and composition outside React. */

export interface SurfaceViolation {
  rule: 'composition.surface';
  chain: string[];
  why: string;
}

export const SURFACE_PROBE = `(() => {
  const ROLES = new Set(['panel', 'well', 'plate']);
  const out = [];
  for (const el of document.querySelectorAll('[data-surface-role]')) {
    const self = el.getAttribute('data-surface-role');
    if (!ROLES.has(self)) continue;
    const chain = [];
    for (let node = el; node; node = node.parentElement) {
      const role = node.getAttribute && node.getAttribute('data-surface-role');
      if (ROLES.has(role)) chain.unshift(role);
    }
    const label = el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/)[0] : '');
    if (chain.length > 2) out.push({ rule: 'composition.surface', chain, why: 'painted depth ' + chain.length + ' at ' + label });
    else if (chain.length > 1 && self === 'panel') out.push({ rule: 'composition.surface', chain, why: 'panel lifts inside ' + chain[chain.length - 2] + ' at ' + label });
    else if (chain.length > 1 && chain[chain.length - 2] === self) out.push({ rule: 'composition.surface', chain, why: self + ' repeats inside itself at ' + label });
  }
  return out;
})()`;
