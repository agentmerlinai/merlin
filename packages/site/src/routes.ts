/* Resolve an authored IA plan into the route manifest. This is the only place
   that decides which URLs exist: documents and tiers are authored, components
   and reference leaves are derived from the model. The engine takes the plan as
   data, so a package never imports a consumer's site. */

import { kebab } from '@merlin/ui/contract';
import type { Model } from '@merlin/engine';
import type { MerlinFacts } from '@merlin/provider-merlin';
import type { DocumentNode, Route, RouteParams, RoutePlan, SectionRef } from './config.ts';

type RouteInput = {
  id: string;
  parent: string | null;
  label: string;
  path: string;
  kind: string;
  params?: RouteParams;
  title: string;
  description: string;
  lead?: string;
  nav?: boolean;
};

const outFor = (path: string): string => (path === '/' ? 'index.html' : `${path.slice(1)}index.html`);

function delivery(plan: RoutePlan, kind: string) {
  const entry = plan.kinds[kind];
  if (!entry) throw new Error(`routes: unknown page kind "${kind}"`);
  return entry;
}

function route(plan: RoutePlan, input: RouteInput): Route {
  const { id, parent, label, path, kind, params, title, description, lead, nav = true } = input;
  const { entry, styles, ssr } = delivery(plan, kind);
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
    canonical: `${plan.origin}${path}`,
    ...(lead ? { lead } : {}),
  };
}

/* A component's place in the reading order is authored next to its contract.
   The order must be a number and unique inside the tier. */
export function tierMembers(model: Model, tierId: string): MerlinFacts['components'] {
  const facts = model.facts['merlin'] as unknown as MerlinFacts;
  const members = facts.components.filter((component) => component.contract.docs?.tier === tierId);
  const missing = members.filter((component) => typeof component.contract.docs?.order !== 'number');
  if (missing.length > 0) {
    throw new Error(`routes: missing docs.order: ${missing.map((component) => component.name).join(', ')}`);
  }
  const orders = members.map((component) => component.contract.docs?.order);
  if (new Set(orders).size !== orders.length) {
    throw new Error(`routes: docs.order repeats inside tier "${tierId}"`);
  }
  return [...members].sort(
    (a, b) => (a.contract.docs?.order ?? 0) - (b.contract.docs?.order ?? 0) || a.name.localeCompare(b.name),
  );
}

function componentRoute(plan: RoutePlan, node: DocumentNode, component: MerlinFacts['components'][number], parent: string): Route {
  const docs = component.contract.docs;
  if (!docs) throw new Error(`routes: ${component.name} is missing contract.docs`);
  const slug = kebab(component.name);
  return route(plan, {
    id: `${node.id}-${slug}`,
    parent,
    label: component.name,
    path: `${node.base ?? node.path}${slug}/`,
    kind: 'catalog-component',
    params: { component: slug },
    title: `${component.name} — ${plan.siteName} design system`,
    description: docs.when,
    lead: docs.when,
  });
}

function tierRoutes(plan: RoutePlan, node: DocumentNode, model: Model): Route[] {
  const seen = new Set<string>();
  const routes: Route[] = [];
  for (const tier of node.tiers ?? []) {
    if (seen.has(tier.id)) throw new Error(`routes: tier "${tier.id}" repeats`);
    seen.add(tier.id);
    const id = `${node.id}-${tier.id}`;
    const members = tierMembers(model, tier.id);
    if (members.length === 0) throw new Error(`routes: tier "${tier.id}" has no components`);
    routes.push(route(plan, {
      id,
      parent: node.id,
      label: tier.label,
      path: tier.href,
      kind: 'catalog-tier',
      params: { tier: tier.id },
      title: `${plan.siteName} design system — ${tier.label.toLowerCase()}`,
      description: `${tier.lead} ${tier.detail}`,
      lead: tier.lead,
    }));
    routes.push(...members.map((component) => componentRoute(plan, node, component, id)));
  }
  return routes;
}

function referenceRoutes(plan: RoutePlan, node: DocumentNode): Route[] {
  return (node.domains ?? []).map((domain) =>
    route(plan, {
      id: `${node.id}-${domain.id}`,
      parent: node.id,
      label: domain.label,
      path: domain.href,
      kind: 'reference-domain',
      params: { domain: domain.id },
      title: `${domain.label} — ${plan.siteName} design system reference`,
      description: domain.lead,
      lead: domain.lead,
    }),
  );
}

function walk(plan: RoutePlan, nodes: DocumentNode[], model: Model, parent: string | null = null, routes: Route[] = []): Route[] {
  for (const node of nodes) {
    routes.push(route(plan, {
      id: node.id,
      parent,
      label: node.label,
      path: node.path,
      kind: node.kind,
      title: node.title,
      description: node.description,
      lead: node.lead,
    }));
    if (node.tiers) routes.push(...tierRoutes(plan, node, model));
    if (node.domains) routes.push(...referenceRoutes(plan, node));
    if (node.children) walk(plan, node.children, model, node.id, routes);
  }
  return routes;
}

function assertRoutes(routes: Route[], model: Model): void {
  const facts = model.facts['merlin'] as unknown as MerlinFacts;
  const ids = new Set();
  const paths = new Set();
  for (const item of routes) {
    if (ids.has(item.id)) throw new Error(`routes: id "${item.id}" repeats`);
    if (paths.has(item.path)) throw new Error(`routes: path "${item.path}" repeats`);
    ids.add(item.id);
    paths.add(item.path);
    if (!item.title || !item.description) throw new Error(`routes: "${item.id}" needs a title and description`);
  }
  const pages = new Set(routes.filter((item) => item.kind === 'catalog-component').map((item) => item.params?.['component']));
  const missing = facts.components
    .map((component) => kebab(component.name))
    .filter((slug) => !pages.has(slug));
  if (missing.length > 0) {
    throw new Error(`routes: no page for ${missing.join(', ')}. Add the component's tier to the plan.`);
  }
}

/* A journey may only point at a real page, and every document must appear in
   at least one journey. The hub cannot advertise a path the reader cannot take. */
function assertJourneys(routes: Route[], plan: RoutePlan): void {
  const ids = new Set(routes.map((item) => item.id));
  const used = new Set(plan.journeys.flatMap((journey) => journey.steps));
  for (const journey of plan.journeys) {
    for (const step of journey.steps) {
      if (!ids.has(step)) throw new Error(`routes: journey "${journey.id}" names unknown route "${step}"`);
    }
  }
  const missing = plan.docs.children.filter((document) => !used.has(document.id));
  if (missing.length > 0) {
    throw new Error(`routes: no journey reaches ${missing.map((document) => document.id).join(', ')}`);
  }
}

export function buildRoutes(model: Model, plan: RoutePlan): Route[] {
  const facts = model.facts['merlin'] as unknown as MerlinFacts | undefined;
  if (!Array.isArray(facts?.components)) throw new Error('routes: the model has no components');
  const home = route(plan, {
    id: plan.home.id,
    parent: null,
    label: plan.home.id,
    path: plan.home.path,
    kind: plan.home.kind,
    title: plan.home.title,
    description: plan.home.description,
    nav: false,
  });
  const routes = [home, ...walk(plan, [plan.docs], model)];
  assertRoutes(routes, model);
  assertJourneys(routes, plan);
  return routes;
}

/* Search reads one generated file. It carries every route and every section a
   reader can land on, so the index cannot omit a page. */
export function buildDocsIndex(model: Model, routes: Route[], plan: RoutePlan) {
  return {
    $comment: 'Generated by @merlin/site. Do not edit.',
    routes: routes.map((item) => ({
      id: item.id,
      path: item.path,
      kind: item.kind,
      title: item.title,
      description: item.description,
      sections: plan.sections(item, model),
    })),
  };
}

export type Document = ReturnType<typeof buildDocsIndex>['routes'][number];
export type { SectionRef };
