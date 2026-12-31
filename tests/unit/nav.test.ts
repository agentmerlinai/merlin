/* Static guard for the one nav manifest. Every page that has a nav node must
   reach it from a root, with one label, one parent, and a real path; a page
   that drifts from the tree fails here instead of shipping a dead breadcrumb. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { routes } from '../../apps/web/routes.ts';
import { firstDocument, navGroups, navNodes, navTree, trail } from '../../apps/web/src/data/nav.ts';
import type { NavItem } from '../../apps/web/src/data/nav.ts';

const noded = routes.filter((route) => route.nav);
const routed = routes.map((route) => route.id);

test('nav: home and the docs redirect are the only pages without a node', () => {
  const home = routes.find((route) => route.id === 'home');
  assert.ok(home, 'the home route exists');
  assert.equal(home.nav, null);
  assert.deepEqual(routed.filter((id) => !noded.some((route) => route.id === id)).sort(), ['docs', 'home']);
});

test('nav: every route is one node and every node is one route', () => {
  assert.deepEqual(
    navNodes.map((node) => node.id).sort(),
    noded.map((route) => route.id).sort()
  );
});

test('nav: node hrefs are the route paths', () => {
  for (const node of navNodes) {
    const route = routes.find((candidate) => candidate.id === node.id);
    assert.ok(route, `${node.id}: route is missing`);
    assert.ok(route.nav, `${node.id}: route has no nav node`);
    assert.equal(node.href, route.path, `${node.id}: href is not its path`);
    assert.equal(node.label, route.nav.label, `${node.id}: label is not its manifest label`);
  }
});

test('nav: every parent exists', () => {
  for (const node of navNodes) {
    if (node.parent === null) continue;
    assert.ok(navNodes.some((candidate) => candidate.id === node.parent),
      `${node.id}: parent "${node.parent}" is not a nav node`);
    assert.notEqual(node.parent, node.id, `${node.id}: cannot parent itself`);
  }
});

test('nav: labels are unique, sentence case, and at most two words', () => {
  const labels = navNodes.map((node) => node.label);
  assert.equal(new Set(labels).size, labels.length, `duplicate labels: ${labels.join(', ')}`);
  for (const label of labels) {
    assert.ok(label.split(' ').length <= 2, `"${label}" is longer than two words`);
    /* A component keeps its exported name (CodeBlock, AgentCard); every other
       label is sentence case. */
    assert.ok(
      /^[A-Z][^A-Z]*$/.test(label) || /^[A-Z][A-Za-z0-9]*$/.test(label),
      `"${label}" is not sentence case`,
    );
  }
});

test('nav: the tree is at most four levels below its root', () => {
  for (const node of navNodes) {
    const path = trail(node.id);
    /* A component sits four deep: root document, components, tier group,
       leaf. Only the current branch expands. */
    assert.ok(path.length <= 5, `${node.id}: ${path.length} levels (${path.map((n) => n.id).join(' > ')})`);
    const last = path.at(-1);
    assert.ok(last, `${node.id}: empty trail`);
    assert.equal(last.id, node.id, `${node.id}: trail does not end on the page`);
  }
});

test('nav: tiers descend from the components page', () => {
  for (const id of ['design-system-components-blocks', 'design-system-components-structures', 'design-system-components-compositions']) {
    assert.deepEqual(trail(id).map((node) => node.id), ['design-system', 'design-system-components', id]);
  }
});

test('nav: the docs redirect targets the first root document, whatever it is', () => {
  const redirect = routes.find((route) => route.id === 'docs');
  assert.ok(redirect, 'the docs redirect route exists');
  assert.equal(redirect.redirect, navTree[0]?.href);
  /* The header door derives from the same first document. */
  assert.equal(firstDocument().href, redirect.redirect);
});

/* The sidebar speaks two domains. Every root names exactly one, in manifest
   order, and no child page carries a domain of its own. */
test('nav: roots are grouped into the runtime and presentation domains', () => {
  const roots = navNodes.filter((node) => node.parent === null);
  assert.deepEqual(navGroups.map((group) => group.label), ['How work runs', 'Presentation system']);
  assert.deepEqual(navGroups.flatMap((group) => group.items.map((item) => item.id)), roots.map((node) => node.id));
  assert.deepEqual(navGroups.map((group) => group.items.map((item) => item.label)), [
    ['Runtime', 'Galahad', 'Development process', 'Engine'],
    ['Design system', 'Surface compiler', 'Diagrams'],
  ]);
  for (const node of navNodes) {
    if (node.parent === null) assert.ok(node.group, `${node.id}: root has no group`);
    else assert.equal(node.group, undefined, `${node.id}: non-root names a group`);
  }
});

test('nav: the tree holds every root once, in manifest order', () => {
  const roots = navNodes.filter((node) => node.parent === null).map((node) => node.id);
  assert.deepEqual(navTree.map((item) => item.id), roots);
  const walked: string[] = [];
  const walk = (items: NavItem[]): void => items.forEach((item) => { walked.push(item.id); walk(item.children); });
  walk(navTree);
  assert.deepEqual(walked.sort(), navNodes.map((node) => node.id).sort());
});
