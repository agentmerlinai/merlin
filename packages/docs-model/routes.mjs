/* Resolve the authored IA plan into the route manifest. This is the only place
   that decides which URLs exist: documents and tiers are authored, components
   and reference leaves are derived from the model and the section metas. A
   component without a tier, or a tier without a component, fails the build.

   The output is plain data; `apps/web/routes.generated.mjs` carries its bytes. */

import { DOCS, DOCUMENTS, HOME, KINDS } from '../../apps/web/src/docs/plan.mjs';
import { COMPONENT_SECTIONS } from '../../apps/web/src/pages/design-system/component-meta.mjs';
import { ARCHITECTURE_CHAPTERS, ROADMAP_SECTIONS } from '../../apps/web/src/pages/architecture/meta.mjs';
import { STORY_SECTIONS } from '../../apps/web/src/pages/design-system/story-meta.mjs';
import { REFERENCE_DOMAINS } from '../../apps/web/src/pages/design-system/reference-meta.mjs';
import { JOURNEYS } from '../../apps/web/src/docs/journeys.mjs';

const ORIGIN = 'https://agentmerlin.ai';

const kebab = (name) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

const outFor = (path) => (path === '/' ? 'index.html' : `${path.slice(1)}index.html`);

function delivery(kind) {
  const entry = KINDS[kind];
  if (!entry) throw new Error(`routes: unknown page kind "${kind}"`);
  return entry;
}

function route({ id, parent, label, path, kind, params, title, description, lead, nav = true }) {
  const { entry, styles, ssr } = delivery(kind);
  if (!path.startsWith('/') || !path.endsWith('/')) {
    throw new Error(`routes: "${id}" path must start and end with "/" (got "${path}")`);
  }
  return {
    id,
    nav: nav ? { label, parent } : null,
    path,
    out: outFor(path),
    kind,
    ...(params ? { params } : {}),
    entry,
    styles,
    ...(ssr === false ? { ssr: false } : {}),
    title,
    description,
    canonical: `${ORIGIN}${path}`,
    ...(lead ? { lead } : {}),
  };
}

/* A component's place in the reading order is authored next to its contract.
   The order must be a number and unique inside the tier. */
function tierMembers(model, tierId) {
  const members = model.components.filter((component) => component.contract?.docs?.tier === tierId);
  const missing = members.filter((component) => typeof component.contract.docs.order !== 'number');
  if (missing.length > 0) {
    throw new Error(`routes: missing docs.order: ${missing.map((component) => component.name).join(', ')}`);
  }
  const orders = members.map((component) => component.contract.docs.order);
  if (new Set(orders).size !== orders.length) {
    throw new Error(`routes: docs.order repeats inside tier "${tierId}"`);
  }
  return [...members].sort(
    (a, b) => a.contract.docs.order - b.contract.docs.order || a.name.localeCompare(b.name),
  );
}

function componentRoute(node, component, parent) {
  const docs = component.contract?.docs;
  if (!docs) throw new Error(`routes: ${component.name} is missing contract.docs`);
  const slug = kebab(component.name);
  return route({
    id: `${node.id}-${slug}`,
    parent,
    label: component.name,
    path: `${node.base}${slug}/`,
    kind: 'catalog-component',
    params: { component: slug },
    title: `${component.name} — Merlin design system`,
    description: docs.when,
    lead: docs.when,
  });
}

function tierRoutes(node, model) {
  const seen = new Set();
  const routes = [];
  for (const tier of node.tiers) {
    if (seen.has(tier.id)) throw new Error(`routes: tier "${tier.id}" repeats`);
    seen.add(tier.id);
    const id = `${node.id}-${tier.id}`;
    const members = tierMembers(model, tier.id);
    if (members.length === 0) throw new Error(`routes: tier "${tier.id}" has no components`);
    routes.push(route({
      id,
      parent: node.id,
      label: tier.label,
      path: tier.href,
      kind: 'catalog-tier',
      params: { tier: tier.id },
      title: `Merlin design system — ${tier.label.toLowerCase()}`,
      description: `${tier.lead} ${tier.detail}`,
      lead: tier.lead,
    }));
    routes.push(...members.map((component) => componentRoute(node, component, id)));
  }
  return routes;
}

function referenceRoutes(node) {
  return node.domains.map((domain) =>
    route({
      id: `${node.id}-${domain.id}`,
      parent: node.id,
      label: domain.label,
      path: domain.href,
      kind: 'reference-domain',
      params: { domain: domain.id },
      title: `${domain.label} — Merlin design system reference`,
      description: domain.lead,
      lead: domain.lead,
    }),
  );
}

function walk(nodes, model, parent = null, routes = []) {
  for (const node of nodes) {
    routes.push(route({
      id: node.id,
      parent,
      label: node.label,
      path: node.path,
      kind: node.kind,
      title: node.title,
      description: node.description,
      lead: node.lead,
    }));
    if (node.tiers) routes.push(...tierRoutes(node, model));
    if (node.domains) routes.push(...referenceRoutes(node));
    if (node.children) walk(node.children, model, node.id, routes);
  }
  return routes;
}

function assertRoutes(routes, model) {
  const ids = new Set();
  const paths = new Set();
  for (const item of routes) {
    if (ids.has(item.id)) throw new Error(`routes: id "${item.id}" repeats`);
    if (paths.has(item.path)) throw new Error(`routes: path "${item.path}" repeats`);
    ids.add(item.id);
    paths.add(item.path);
    if (!item.title || !item.description) throw new Error(`routes: "${item.id}" needs a title and description`);
  }
  const pages = new Set(routes.filter((item) => item.kind === 'catalog-component').map((item) => item.params.component));
  const missing = model.components
    .map((component) => kebab(component.name))
    .filter((slug) => !pages.has(slug));
  if (missing.length > 0) {
    throw new Error(`routes: no page for ${missing.join(', ')}. Add the component's tier to the plan.`);
  }
}

/* A journey may only point at a real page, and every document must appear in
   at least one journey. The hub cannot advertise a path the reader cannot take. */
function assertJourneys(routes) {
  const ids = new Set(routes.map((item) => item.id));
  const used = new Set(JOURNEYS.flatMap((journey) => journey.steps));
  for (const journey of JOURNEYS) {
    for (const step of journey.steps) {
      if (!ids.has(step)) throw new Error(`routes: journey "${journey.id}" names unknown route "${step}"`);
    }
  }
  const missing = DOCUMENTS.filter((document) => !used.has(document.id));
  if (missing.length > 0) {
    throw new Error(`routes: no journey reaches ${missing.map((document) => document.id).join(', ')}`);
  }
}

export function buildRoutes(model) {
  if (!Array.isArray(model.components)) throw new Error('routes: the model has no components');
  const home = route({
    id: HOME.id,
    parent: null,
    label: HOME.id,
    path: HOME.path,
    kind: HOME.kind,
    title: HOME.title,
    description: HOME.description,
    nav: false,
  });
  const routes = [home, ...walk([DOCS], model)];
  assertRoutes(routes, model);
  assertJourneys(routes);
  return routes;
}

function sectionsFor(item, model) {
  switch (item.kind) {
    case 'story':
      return STORY_SECTIONS;
    case 'architecture':
      return ARCHITECTURE_CHAPTERS;
    case 'roadmap':
      return ROADMAP_SECTIONS;
    case 'reference':
      return REFERENCE_DOMAINS.map(({ id, label }) => ({ id, label }));
    case 'reference-domain': {
      const domain = REFERENCE_DOMAINS.find((entry) => entry.id === item.params?.domain);
      return domain?.sections ?? [];
    }
    case 'catalog-tier': {
      const tier = item.params?.tier;
      return tierMembers(model, tier).map((component) => ({
        id: kebab(component.name),
        label: component.name,
      }));
    }
    case 'catalog-component':
      return COMPONENT_SECTIONS;
    default:
      return [];
  }
}

/* Search reads one generated file. It carries every route and every section a
   reader can land on, so the index cannot omit a page. */
export function buildDocsIndex(model, routes) {
  return {
    $comment: 'Generated by @merlin/docs-model. Do not edit.',
    routes: routes.map((item) => ({
      id: item.id,
      path: item.path,
      kind: item.kind,
      title: item.title,
      description: item.description,
      sections: sectionsFor(item, model),
    })),
  };
}
